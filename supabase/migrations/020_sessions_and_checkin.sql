-- Phase 1, step 1: sessions and check-in data (player and parent app plan).
--
-- Adds the session-based attendance model next to the existing attendance
-- table. Additive only: public.attendance and the current Attendance screens
-- keep working unchanged. Every legacy attendance row is copied into the new
-- tables with a link back to it, and a mirror trigger keeps the copy in step
-- while the old screens are still in use. A reconciliation view shows any
-- player-month where old and new counts differ; it must be empty before the
-- old screens move to /legacy.
--
-- Idempotent: safe to run more than once.

-- 1. Programmes -----------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.programmes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.programmes (name) VALUES
  ('Kwong Academy'), ('Champions'), ('STAY'), ('Champions Football League'), ('Teen Challenge')
ON CONFLICT (name) DO NOTHING;

-- 2. Team settings ----------------------------------------------------------------

ALTER TABLE public.teams
  ADD COLUMN IF NOT EXISTS programme_id uuid REFERENCES public.programmes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'fp',
  ADD COLUMN IF NOT EXISTS checkin_mode text NOT NULL DEFAULT 'qr';

ALTER TABLE public.teams DROP CONSTRAINT IF EXISTS teams_kind_check;
ALTER TABLE public.teams ADD CONSTRAINT teams_kind_check CHECK (kind IN ('fp', 'outside'));
ALTER TABLE public.teams DROP CONSTRAINT IF EXISTS teams_checkin_mode_check;
ALTER TABLE public.teams ADD CONSTRAINT teams_checkin_mode_check CHECK (checkin_mode IN ('qr', 'team_list'));

-- 3. Sessions ----------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid REFERENCES public.teams(id) ON DELETE SET NULL,
  programme_id uuid REFERENCES public.programmes(id) ON DELETE SET NULL,
  type text NOT NULL DEFAULT 'training'
    CHECK (type IN ('training', 'study', 'match_day', 'stay_session')),
  session_date date NOT NULL,
  starts_at timestamptz,
  ends_at timestamptz,
  location text,
  status text NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'open', 'closed', 'confirmed', 'cancelled')),
  checkin_opens_at timestamptz,
  checkin_closes_at timestamptz,
  checkin_interval_seconds integer NOT NULL DEFAULT 1800 CHECK (checkin_interval_seconds BETWEEN 10 AND 86400),
  confirmed_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  confirmed_at timestamptz,
  source text NOT NULL DEFAULT 'app' CHECK (source IN ('app', 'legacy')),
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);

COMMENT ON TABLE public.sessions IS
  'One row per class, training or match. Legacy rows (source = legacy) are one per team and date, copied from public.attendance.';

CREATE INDEX IF NOT EXISTS sessions_team_date_idx ON public.sessions (team_id, session_date);
CREATE INDEX IF NOT EXISTS sessions_date_idx ON public.sessions (session_date);

-- The QR secret lives in its own table with no policies, so no client can read
-- it directly. Coach screens get it through a checked function in a later step.
CREATE TABLE IF NOT EXISTS public.session_secrets (
  session_id uuid PRIMARY KEY REFERENCES public.sessions(id) ON DELETE CASCADE,
  -- 32 random bytes from core functions, so it works whichever schema pgcrypto lives in
  checkin_secret bytea NOT NULL DEFAULT decode(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'hex'),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Session attendance -------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.session_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('present', 'late', 'absent', 'excused')),
  reason text CHECK (reason IN ('sick', 'exams', 'no_transport', 'other')),
  reason_note text,
  method text NOT NULL
    CHECK (method IN ('qr', 'team_list', 'team_sheet', 'coach_manual', 'legacy_import')),
  checked_in_at timestamptz,
  recorded_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  legacy_attendance_id uuid UNIQUE REFERENCES public.attendance(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, player_id)
);

CREATE INDEX IF NOT EXISTS session_attendance_player_idx ON public.session_attendance (player_id);

-- 5. Check-in attempts (audit trail) -------------------------------------------------

CREATE TABLE IF NOT EXISTS public.checkin_attempts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  session_id uuid REFERENCES public.sessions(id) ON DELETE CASCADE,
  player_id uuid REFERENCES public.players(id) ON DELETE CASCADE,
  auth_user_id uuid,
  device_id text,
  result text NOT NULL
    CHECK (result IN ('ok', 'expired', 'wrong_session', 'not_rostered', 'outside_window', 'duplicate', 'not_allowed')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS checkin_attempts_session_idx ON public.checkin_attempts (session_id, created_at);

-- 6. updated_at -------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_updated_at_snake()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sessions_set_updated_at ON public.sessions;
CREATE TRIGGER sessions_set_updated_at BEFORE UPDATE ON public.sessions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_snake();
DROP TRIGGER IF EXISTS session_attendance_set_updated_at ON public.session_attendance;
CREATE TRIGGER session_attendance_set_updated_at BEFORE UPDATE ON public.session_attendance
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_snake();

-- 7. Who works with a team ---------------------------------------------------------
-- Admins work with every team. Otherwise the main coach, coaches, volunteers and
-- team staff (team managers) listed on the team. Used for hand check-ins,
-- decided 14 Dec 2026: coaches, team managers and volunteers can check players in.

CREATE OR REPLACE FUNCTION public.is_team_staff(p_team_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN public.current_staff_role() = 'admin' THEN true
    WHEN p_team_id IS NULL OR auth.uid() IS NULL THEN false
    ELSE EXISTS (
      SELECT 1 FROM public.teams t
      WHERE t.id = p_team_id
        AND (
          t."mainCoachId" = auth.uid()
          OR auth.uid() = ANY (COALESCE(t."coachIds", '{}'))
          OR auth.uid() = ANY (COALESCE(t."volunteerIds", '{}'))
          OR auth.uid() = ANY (COALESCE(t."staffIds", '{}'))
        )
    )
  END
$$;

REVOKE ALL ON FUNCTION public.is_team_staff(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_team_staff(uuid) TO authenticated, service_role;

-- 8. Access rules -----------------------------------------------------------------

ALTER TABLE public.programmes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.checkin_attempts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.programmes, public.sessions, public.session_secrets,
  public.session_attendance, public.checkin_attempts FROM anon;
REVOKE ALL ON public.session_secrets FROM authenticated;
REVOKE ALL ON public.checkin_attempts FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.programmes, public.sessions, public.session_attendance TO authenticated;
GRANT SELECT ON public.checkin_attempts TO authenticated;

DROP POLICY IF EXISTS "Staff can view programmes" ON public.programmes;
CREATE POLICY "Staff can view programmes" ON public.programmes
  FOR SELECT TO authenticated USING (public.is_staff());
DROP POLICY IF EXISTS "Admins can manage programmes" ON public.programmes;
CREATE POLICY "Admins can manage programmes" ON public.programmes
  FOR ALL TO authenticated
  USING (public.has_staff_role(ARRAY['admin'])) WITH CHECK (public.has_staff_role(ARRAY['admin']));

DROP POLICY IF EXISTS "Staff can view sessions" ON public.sessions;
CREATE POLICY "Staff can view sessions" ON public.sessions
  FOR SELECT TO authenticated USING (public.is_staff());
DROP POLICY IF EXISTS "Team staff can create sessions" ON public.sessions;
CREATE POLICY "Team staff can create sessions" ON public.sessions
  FOR INSERT TO authenticated WITH CHECK (public.is_team_staff(team_id));
DROP POLICY IF EXISTS "Team staff can update sessions" ON public.sessions;
CREATE POLICY "Team staff can update sessions" ON public.sessions
  FOR UPDATE TO authenticated
  USING (public.is_team_staff(team_id)) WITH CHECK (public.is_team_staff(team_id));
DROP POLICY IF EXISTS "Admins can delete sessions" ON public.sessions;
CREATE POLICY "Admins can delete sessions" ON public.sessions
  FOR DELETE TO authenticated USING (public.has_staff_role(ARRAY['admin']));

DROP POLICY IF EXISTS "Staff can view session attendance" ON public.session_attendance;
CREATE POLICY "Staff can view session attendance" ON public.session_attendance
  FOR SELECT TO authenticated USING (public.is_staff());
DROP POLICY IF EXISTS "Team staff can record attendance" ON public.session_attendance;
CREATE POLICY "Team staff can record attendance" ON public.session_attendance
  FOR ALL TO authenticated
  USING (public.is_team_staff((SELECT s.team_id FROM public.sessions s WHERE s.id = session_id)))
  WITH CHECK (public.is_team_staff((SELECT s.team_id FROM public.sessions s WHERE s.id = session_id)));

DROP POLICY IF EXISTS "Team staff can view check-in attempts" ON public.checkin_attempts;
CREATE POLICY "Team staff can view check-in attempts" ON public.checkin_attempts
  FOR SELECT TO authenticated
  USING (public.is_team_staff((SELECT s.team_id FROM public.sessions s WHERE s.id = session_id)));

-- 9. Copy legacy attendance --------------------------------------------------------

CREATE OR REPLACE FUNCTION public.legacy_reason_code(p_reason text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN p_reason IS NULL OR btrim(p_reason) = '' THEN NULL
    WHEN p_reason ~* '(\mmc\M|sick|\mill\M|injur|fever|stomach|eye|physio|elbow|hospital|medical|doctor)' THEN 'sick'
    WHEN p_reason ~* '(psle|exam|\mwa\M|test|study|studying|revision)' THEN 'exams'
    WHEN p_reason ~* '(transport|bus|ride)' THEN 'no_transport'
    ELSE 'other'
  END
$$;

CREATE OR REPLACE FUNCTION public.legacy_session_for(p_team_id uuid, p_date date)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  SELECT id INTO v_id FROM public.sessions
  WHERE source = 'legacy' AND session_date = p_date
    AND team_id IS NOT DISTINCT FROM p_team_id
  LIMIT 1;
  IF v_id IS NULL THEN
    INSERT INTO public.sessions (team_id, programme_id, session_date, status, source)
    VALUES (p_team_id, (SELECT programme_id FROM public.teams WHERE id = p_team_id), p_date, 'confirmed', 'legacy')
    RETURNING id INTO v_id;
  END IF;
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.legacy_session_for(uuid, date) FROM PUBLIC, anon, authenticated;

CREATE UNIQUE INDEX IF NOT EXISTS sessions_legacy_team_date_uniq
  ON public.sessions (COALESCE(team_id, '00000000-0000-0000-0000-000000000000'::uuid), session_date)
  WHERE source = 'legacy';

INSERT INTO public.sessions (team_id, programme_id, session_date, status, source)
SELECT DISTINCT a."teamId", t.programme_id, a.date, 'confirmed', 'legacy'
FROM public.attendance a
LEFT JOIN public.teams t ON t.id = a."teamId"
WHERE NOT EXISTS (
  SELECT 1 FROM public.sessions s
  WHERE s.source = 'legacy' AND s.session_date = a.date
    AND s.team_id IS NOT DISTINCT FROM a."teamId"
);

INSERT INTO public.session_attendance
  (session_id, player_id, status, reason, reason_note, method, recorded_by, legacy_attendance_id, created_at)
SELECT s.id, a."playerId",
  CASE a.status WHEN 'attended' THEN 'present' ELSE a.status END,
  public.legacy_reason_code(a.reason),
  a.reason,
  'legacy_import',
  a."updatedByUserId",
  a.id,
  a."createdAt"
FROM public.attendance a
JOIN public.sessions s
  ON s.source = 'legacy' AND s.session_date = a.date
 AND s.team_id IS NOT DISTINCT FROM a."teamId"
WHERE NOT EXISTS (SELECT 1 FROM public.session_attendance sa WHERE sa.legacy_attendance_id = a.id)
ON CONFLICT (session_id, player_id) DO NOTHING;

-- 10. Mirror trigger: keep the copy in step while the old screens are in use ----

CREATE OR REPLACE FUNCTION public.mirror_legacy_attendance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.session_attendance WHERE legacy_attendance_id = OLD.id;
    RETURN OLD;
  END IF;

  v_session := public.legacy_session_for(NEW."teamId", NEW.date);

  IF TG_OP = 'UPDATE' THEN
    DELETE FROM public.session_attendance
    WHERE legacy_attendance_id = NEW.id AND session_id <> v_session;
  END IF;

  INSERT INTO public.session_attendance
    (session_id, player_id, status, reason, reason_note, method, recorded_by, legacy_attendance_id, created_at)
  VALUES (
    v_session, NEW."playerId",
    CASE NEW.status WHEN 'attended' THEN 'present' ELSE NEW.status END,
    public.legacy_reason_code(NEW.reason), NEW.reason,
    'legacy_import', NEW."updatedByUserId", NEW.id, NEW."createdAt"
  )
  ON CONFLICT (session_id, player_id) DO UPDATE SET
    status = EXCLUDED.status,
    reason = EXCLUDED.reason,
    reason_note = EXCLUDED.reason_note,
    recorded_by = EXCLUDED.recorded_by,
    legacy_attendance_id = EXCLUDED.legacy_attendance_id
  WHERE public.session_attendance.method = 'legacy_import';

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.mirror_legacy_attendance() FROM PUBLIC, anon, authenticated;

-- Deletes run BEFORE, so the copy goes before the foreign key clears its link.
DROP TRIGGER IF EXISTS attendance_mirror_to_sessions ON public.attendance;
CREATE TRIGGER attendance_mirror_to_sessions
  AFTER INSERT OR UPDATE ON public.attendance
  FOR EACH ROW EXECUTE FUNCTION public.mirror_legacy_attendance();
DROP TRIGGER IF EXISTS attendance_mirror_delete ON public.attendance;
CREATE TRIGGER attendance_mirror_delete
  BEFORE DELETE ON public.attendance
  FOR EACH ROW EXECUTE FUNCTION public.mirror_legacy_attendance();

-- 11. Reconciliation ----------------------------------------------------------------
-- One row per player, team and month where the old and new counts differ.
-- Empty means the copy matches. security_invoker: the caller's own access rules apply.

CREATE OR REPLACE VIEW public.attendance_reconciliation
WITH (security_invoker = true) AS
WITH old AS (
  SELECT "playerId" AS player_id, "teamId" AS team_id, date_trunc('month', date)::date AS month,
    count(*) FILTER (WHERE status = 'attended') AS present,
    count(*) FILTER (WHERE status = 'excused') AS excused,
    count(*) FILTER (WHERE status = 'absent') AS absent
  FROM public.attendance GROUP BY 1, 2, 3
), new AS (
  SELECT sa.player_id, s.team_id, date_trunc('month', s.session_date)::date AS month,
    count(*) FILTER (WHERE sa.status IN ('present', 'late')) AS present,
    count(*) FILTER (WHERE sa.status = 'excused') AS excused,
    count(*) FILTER (WHERE sa.status = 'absent') AS absent
  FROM public.session_attendance sa
  JOIN public.sessions s ON s.id = sa.session_id
  WHERE sa.legacy_attendance_id IS NOT NULL
  GROUP BY 1, 2, 3
)
SELECT COALESCE(o.player_id, n.player_id) AS player_id,
  COALESCE(o.team_id, n.team_id) AS team_id,
  COALESCE(o.month, n.month) AS month,
  o.present AS old_present, n.present AS new_present,
  o.excused AS old_excused, n.excused AS new_excused,
  o.absent AS old_absent, n.absent AS new_absent
FROM old o
FULL JOIN new n
  ON n.player_id = o.player_id AND n.team_id IS NOT DISTINCT FROM o.team_id AND n.month = o.month
WHERE o.present IS DISTINCT FROM n.present
   OR o.excused IS DISTINCT FROM n.excused
   OR o.absent IS DISTINCT FROM n.absent;

REVOKE ALL ON public.attendance_reconciliation FROM anon;
GRANT SELECT ON public.attendance_reconciliation TO authenticated;

-- Quick check after running (both should be equal; the second query should return no rows):
-- SELECT (SELECT count(*) FROM public.attendance) AS old_rows,
--        (SELECT count(*) FROM public.session_attendance WHERE legacy_attendance_id IS NOT NULL) AS new_rows;
-- SELECT * FROM public.attendance_reconciliation;
