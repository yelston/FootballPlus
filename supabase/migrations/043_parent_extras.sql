-- 043 Parent extras (Phase 3). Additive.
-- Brief: parent accounts see the next session, the match schedule, and give a one-tap absence
-- reason (sick, exams, no transport). A reason from a parent doesn't break a streak or count
-- toward the 2-missed alert (excused).
-- * team_schedule: each team's weekly training (day, time, place). Set by admins or the team's staff.
-- * team_events: one-off dates: a match, an extra training, or a cancelled training day.
-- * absence_notices: a parent says a child can't come on a date, with a reason. When the app later
--   records that child absent for that team and day, it is recorded as excused with the reason
--   (trigger below), so close_finished_sessions and confirm_session need no change.

-- 1. Weekly schedule ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.team_schedule (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  weekday smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),   -- 0 = Sunday, as extract(dow)
  starts_at time NOT NULL,
  ends_at time NOT NULL,
  location text CHECK (length(location) <= 120),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);
CREATE INDEX IF NOT EXISTS team_schedule_team ON public.team_schedule (team_id) WHERE active;

-- 2. One-off dates ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.team_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('match', 'training', 'cancelled', 'other')),
  event_date date NOT NULL,
  starts_at time,
  ends_at time,
  title text CHECK (length(title) <= 100),
  opponent text CHECK (length(opponent) <= 100),
  location text CHECK (length(location) <= 120),
  notes text CHECK (length(notes) <= 300),
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);
CREATE INDEX IF NOT EXISTS team_events_team_date ON public.team_events (team_id, event_date);

-- 3. "Can't come" notices -----------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.absence_notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  notice_date date NOT NULL,
  reason text NOT NULL CHECK (reason IN ('sick', 'exams', 'no_transport', 'other')),
  note text CHECK (length(note) <= 200),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (player_id, team_id, notice_date)
);
CREATE INDEX IF NOT EXISTS absence_notices_team_date ON public.absence_notices (team_id, notice_date);

ALTER TABLE public.team_schedule ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.absence_notices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.team_schedule, public.team_events, public.absence_notices FROM anon, authenticated;
GRANT SELECT ON public.team_schedule, public.team_events, public.absence_notices TO authenticated;
DROP POLICY IF EXISTS "Staff read schedules" ON public.team_schedule;
CREATE POLICY "Staff read schedules" ON public.team_schedule FOR SELECT TO authenticated USING (public.is_staff());
DROP POLICY IF EXISTS "Staff read team events" ON public.team_events;
CREATE POLICY "Staff read team events" ON public.team_events FOR SELECT TO authenticated USING (public.is_staff());
DROP POLICY IF EXISTS "Staff read absence notices" ON public.absence_notices;
CREATE POLICY "Staff read absence notices" ON public.absence_notices FOR SELECT TO authenticated USING (public.is_staff());
-- Families read through family_upcoming(); all writes go through the functions below.

-- 4. Staff: schedule and events -----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.can_edit_team_schedule(p_team_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_staff_role(ARRAY['admin'])
      OR (public.has_staff_role(ARRAY['coach', 'staff', 'volunteer']) AND COALESCE(public.is_team_staff(p_team_id), false))
$$;
REVOKE ALL ON FUNCTION public.can_edit_team_schedule(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_edit_team_schedule(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.save_schedule_slot(p_team_id uuid, p_weekday integer, p_starts_at time, p_ends_at time,
                                                    p_location text DEFAULT NULL, p_slot_id uuid DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF NOT public.can_edit_team_schedule(p_team_id)
     OR (p_slot_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.team_schedule WHERE id = p_slot_id AND team_id = p_team_id)) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF p_slot_id IS NULL THEN
    INSERT INTO public.team_schedule (team_id, weekday, starts_at, ends_at, location)
    VALUES (p_team_id, p_weekday, p_starts_at, p_ends_at, NULLIF(btrim(p_location), ''))
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.team_schedule
    SET weekday = p_weekday, starts_at = p_starts_at, ends_at = p_ends_at, location = NULLIF(btrim(p_location), '')
    WHERE id = p_slot_id RETURNING id INTO v_id;
  END IF;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.save_schedule_slot(uuid, integer, time, time, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_schedule_slot(uuid, integer, time, time, text, uuid) TO authenticated;

-- Removing a weekly slot switches it off (kept for history).
CREATE OR REPLACE FUNCTION public.remove_schedule_slot(p_slot_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_team uuid;
BEGIN
  SELECT team_id INTO v_team FROM public.team_schedule WHERE id = p_slot_id;
  IF v_team IS NULL OR NOT public.can_edit_team_schedule(v_team) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  UPDATE public.team_schedule SET active = false WHERE id = p_slot_id;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.remove_schedule_slot(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_schedule_slot(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.save_team_event(p_team_id uuid, p_kind text, p_event_date date, p_starts_at time DEFAULT NULL,
                                                 p_ends_at time DEFAULT NULL, p_title text DEFAULT NULL,
                                                 p_opponent text DEFAULT NULL, p_location text DEFAULT NULL,
                                                 p_notes text DEFAULT NULL, p_event_id uuid DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF NOT public.can_edit_team_schedule(p_team_id)
     OR (p_event_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.team_events WHERE id = p_event_id AND team_id = p_team_id)) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF p_event_id IS NULL THEN
    INSERT INTO public.team_events (team_id, kind, event_date, starts_at, ends_at, title, opponent, location, notes, created_by)
    VALUES (p_team_id, p_kind, p_event_date, p_starts_at, p_ends_at, NULLIF(btrim(p_title), ''), NULLIF(btrim(p_opponent), ''),
            NULLIF(btrim(p_location), ''), NULLIF(btrim(p_notes), ''), auth.uid())
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.team_events
    SET kind = p_kind, event_date = p_event_date, starts_at = p_starts_at, ends_at = p_ends_at,
        title = NULLIF(btrim(p_title), ''), opponent = NULLIF(btrim(p_opponent), ''),
        location = NULLIF(btrim(p_location), ''), notes = NULLIF(btrim(p_notes), '')
    WHERE id = p_event_id RETURNING id INTO v_id;
  END IF;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.save_team_event(uuid, text, date, time, time, text, text, text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_team_event(uuid, text, date, time, time, text, text, text, text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_team_event(p_event_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_team uuid;
BEGIN
  SELECT team_id INTO v_team FROM public.team_events WHERE id = p_event_id;
  IF v_team IS NULL OR NOT public.can_edit_team_schedule(v_team) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.team_events WHERE id = p_event_id;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.delete_team_event(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_team_event(uuid) TO authenticated;

-- 5. What's coming up for one team --------------------------------------------------------------
-- Weekly training (minus cancelled days) plus one-off events, from today for p_days days.
CREATE OR REPLACE FUNCTION public.team_upcoming(p_team_id uuid, p_days integer DEFAULT 21)
RETURNS TABLE (item_date date, kind text, starts_at time, ends_at time, title text, opponent text, location text,
               notes text, event_id uuid, cancelled boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH days AS (
    SELECT d::date AS day
    FROM generate_series((now() AT TIME ZONE 'Asia/Singapore')::date,
                         (now() AT TIME ZONE 'Asia/Singapore')::date + LEAST(GREATEST(p_days, 1), 120) - 1,
                         interval '1 day') d
  ),
  weekly AS (
    SELECT d.day, 'training'::text AS kind, s.starts_at, s.ends_at, NULL::text AS title, NULL::text AS opponent,
           s.location, NULL::text AS notes,
           -- For a cancelled day, the cancellation's id, so staff can bring the day back.
           (SELECT e.id FROM public.team_events e
            WHERE e.team_id = p_team_id AND e.event_date = d.day AND e.kind = 'cancelled' LIMIT 1) AS event_id,
           EXISTS (SELECT 1 FROM public.team_events e
                   WHERE e.team_id = p_team_id AND e.event_date = d.day AND e.kind = 'cancelled') AS cancelled
    FROM days d JOIN public.team_schedule s
      ON s.team_id = p_team_id AND s.active AND s.weekday = extract(dow FROM d.day)
  ),
  oneoff AS (
    SELECT e.event_date, e.kind, e.starts_at, e.ends_at, e.title, e.opponent, e.location, e.notes, e.id, false
    FROM public.team_events e
    WHERE e.team_id = p_team_id AND e.kind <> 'cancelled'
      AND e.event_date BETWEEN (SELECT min(day) FROM days) AND (SELECT max(day) FROM days)
  )
  SELECT * FROM weekly UNION ALL SELECT * FROM oneoff
  ORDER BY 1, 3 NULLS FIRST
$$;
REVOKE ALL ON FUNCTION public.team_upcoming(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.team_upcoming(uuid, integer) TO authenticated;
-- Called directly only by staff; families go through family_upcoming().
REVOKE EXECUTE ON FUNCTION public.team_upcoming(uuid, integer) FROM authenticated;
CREATE OR REPLACE FUNCTION public.staff_team_upcoming(p_team_id uuid, p_days integer DEFAULT 42)
RETURNS TABLE (item_date date, kind text, starts_at time, ends_at time, title text, opponent text, location text,
               notes text, event_id uuid, cancelled boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT * FROM public.team_upcoming(p_team_id, p_days) WHERE public.is_staff()
$$;
REVOKE ALL ON FUNCTION public.staff_team_upcoming(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_team_upcoming(uuid, integer) TO authenticated;

-- Family: everything coming up for each confirmed child, with any "can't come" already sent.
CREATE OR REPLACE FUNCTION public.family_upcoming(p_days integer DEFAULT 21)
RETURNS TABLE (player_id uuid, first_name text, preferred_name text, team_id uuid, team_name text, item_date date,
               kind text, starts_at time, ends_at time, title text, opponent text, location text, notes text,
               cancelled boolean, absence_reason text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id, p."firstName", p."preferredName", t.id, t.name, u.item_date, u.kind, u.starts_at, u.ends_at,
         u.title, u.opponent, u.location, u.notes, u.cancelled,
         (SELECT n.reason FROM public.absence_notices n
          WHERE n.player_id = p.id AND n.team_id = t.id AND n.notice_date = u.item_date)
  FROM public.family_links fl
  JOIN public.players p ON p.id = fl.player_id
  JOIN public.player_teams pt ON pt."playerId" = p.id
  JOIN public.teams t ON t.id = pt."teamId"
  CROSS JOIN LATERAL public.team_upcoming(t.id, p_days) u
  WHERE fl.family_user_id = auth.uid() AND fl.status = 'confirmed'
  ORDER BY u.item_date, u.starts_at NULLS FIRST, p."firstName"
$$;
REVOKE ALL ON FUNCTION public.family_upcoming(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.family_upcoming(integer) TO authenticated;

-- 6. "Can't come" -------------------------------------------------------------------------------
-- Family sends a reason for today or a day in the next 60. If the app has already marked the child
-- absent for that team and day, that record becomes excused straight away.
CREATE OR REPLACE FUNCTION public.report_absence(p_player_id uuid, p_team_id uuid, p_date date, p_reason text,
                                                p_note text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_today date := (now() AT TIME ZONE 'Asia/Singapore')::date;
BEGIN
  IF NOT public.is_family_of(p_player_id) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.player_teams WHERE "playerId" = p_player_id AND "teamId" = p_team_id) THEN
    RAISE EXCEPTION 'not on this team' USING ERRCODE = '22023';
  END IF;
  IF p_date IS NULL OR p_date < v_today OR p_date > v_today + 60 THEN
    RAISE EXCEPTION 'pick today or a day in the next 60' USING ERRCODE = '22023';
  END IF;
  IF p_reason NOT IN ('sick', 'exams', 'no_transport', 'other') THEN
    RAISE EXCEPTION 'pick a reason' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.absence_notices (player_id, team_id, notice_date, reason, note, created_by)
  VALUES (p_player_id, p_team_id, p_date, p_reason, NULLIF(left(btrim(p_note), 200), ''), auth.uid())
  ON CONFLICT (player_id, team_id, notice_date) DO UPDATE
    SET reason = EXCLUDED.reason, note = EXCLUDED.note, created_by = EXCLUDED.created_by, created_at = now()
  RETURNING id INTO v_id;

  UPDATE public.session_attendance sa
  SET status = 'excused', reason = p_reason,
      reason_note = COALESCE(NULLIF(left(btrim(p_note), 200), ''), 'Parent: ' || replace(p_reason, '_', ' '))
  FROM public.sessions s
  WHERE s.id = sa.session_id AND s.team_id = p_team_id AND s.session_date = p_date
    AND sa.player_id = p_player_id AND sa.status = 'absent';
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.report_absence(uuid, uuid, date, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_absence(uuid, uuid, date, text, text) TO authenticated;

-- Take it back (they can come after all). Doesn't change attendance already recorded.
CREATE OR REPLACE FUNCTION public.cancel_absence(p_player_id uuid, p_team_id uuid, p_date date)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_family_of(p_player_id) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.absence_notices
  WHERE player_id = p_player_id AND team_id = p_team_id AND notice_date = p_date
    AND notice_date >= (now() AT TIME ZONE 'Asia/Singapore')::date;
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.cancel_absence(uuid, uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_absence(uuid, uuid, date) TO authenticated;

-- When the app records an absence, a parent's notice for that team and day turns it into excused.
CREATE OR REPLACE FUNCTION public.apply_absence_notice()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_notice public.absence_notices%ROWTYPE;
BEGIN
  IF NEW.status <> 'absent' OR NEW.method = 'legacy_import' THEN
    RETURN NEW;
  END IF;
  SELECT n.* INTO v_notice
  FROM public.absence_notices n JOIN public.sessions s ON s.team_id = n.team_id AND s.session_date = n.notice_date
  WHERE s.id = NEW.session_id AND n.player_id = NEW.player_id;
  IF FOUND THEN
    NEW.status := 'excused';
    NEW.reason := v_notice.reason;
    NEW.reason_note := COALESCE(v_notice.note, 'Parent: ' || replace(v_notice.reason, '_', ' '));
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.apply_absence_notice() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS session_attendance_absence_notice ON public.session_attendance;
CREATE TRIGGER session_attendance_absence_notice
  BEFORE INSERT ON public.session_attendance
  FOR EACH ROW EXECUTE FUNCTION public.apply_absence_notice();

-- Staff: who can't come to a team on a day.
CREATE OR REPLACE FUNCTION public.team_absence_notices(p_team_id uuid, p_date date DEFAULT NULL)
RETURNS TABLE (player_id uuid, first_name text, last_name text, preferred_name text, reason text, note text, created_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id, p."firstName", p."lastName", p."preferredName", n.reason, n.note, n.created_at
  FROM public.absence_notices n JOIN public.players p ON p.id = n.player_id
  WHERE n.team_id = p_team_id AND n.notice_date = COALESCE(p_date, (now() AT TIME ZONE 'Asia/Singapore')::date)
    AND public.is_staff()
  ORDER BY p."firstName"
$$;
REVOKE ALL ON FUNCTION public.team_absence_notices(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.team_absence_notices(uuid, date) TO authenticated;
