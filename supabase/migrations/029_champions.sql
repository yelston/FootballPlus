-- 029: Champions flag and mentors (brief, Phase 1)
-- The brief: "A Champions flag on the player profile, set by staff only. Coaches,
-- parents and other players never see who is a Champion." Every staff account can
-- read the players table, so the flag can't be a players column. It lives in its own
-- table that only admins, and the child's own mentor, can read. Each Champion has a
-- named mentor (any staff account), who gets the 2-missed-sessions follow-up (028).
-- Additive: one table, two functions; check_missed_sessions (028) re-created so a
-- Champion's mentor comes first. Also tidies 028: Supabase's default privileges give
-- signed-in users INSERT/UPDATE/DELETE on new tables; RLS already blocked them, and
-- now the grants are gone too.

-- 1. Who is a Champion ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.player_champions (
  player_id uuid PRIMARY KEY REFERENCES public.players(id) ON DELETE CASCADE,
  active boolean NOT NULL DEFAULT true,
  mentor_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  start_date date,             -- agreed start, for the pre/post surveys and the grant report
  ended_on date,               -- set when the flag is turned off; the row is kept for reports
  set_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS player_champions_mentor ON public.player_champions (mentor_id) WHERE active;

ALTER TABLE public.player_champions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins and the mentor see Champions" ON public.player_champions;
CREATE POLICY "Admins and the mentor see Champions" ON public.player_champions
  FOR SELECT TO authenticated
  USING (public.has_staff_role(ARRAY['admin']) OR mentor_id = auth.uid());
REVOKE ALL ON public.player_champions FROM anon, authenticated;
GRANT SELECT ON public.player_champions TO authenticated;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.player_alerts FROM anon, authenticated;

-- 2. Set or change (admins only) ----------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_champion(
  p_player_id uuid,
  p_active boolean,
  p_mentor_id uuid DEFAULT NULL,
  p_start_date date DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_staff_role(ARRAY['admin']) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF p_mentor_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_mentor_id) THEN
    RAISE EXCEPTION 'mentor must be a staff account' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.player_champions AS c (player_id, active, mentor_id, start_date, ended_on, set_by)
  VALUES (p_player_id, p_active, p_mentor_id, p_start_date,
          CASE WHEN p_active THEN NULL ELSE (now() AT TIME ZONE 'Asia/Singapore')::date END, auth.uid())
  ON CONFLICT (player_id) DO UPDATE
    SET active = EXCLUDED.active,
        mentor_id = EXCLUDED.mentor_id,
        start_date = EXCLUDED.start_date,
        ended_on = CASE
          WHEN EXCLUDED.active THEN NULL
          WHEN c.active THEN EXCLUDED.ended_on
          ELSE c.ended_on
        END,
        set_by = auth.uid(),
        updated_at = now();

  -- Open follow-ups for this child move to the new mentor.
  IF p_active AND p_mentor_id IS NOT NULL THEN
    UPDATE public.player_alerts SET assigned_to = p_mentor_id
    WHERE player_id = p_player_id AND status = 'open';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.set_champion(uuid, boolean, uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_champion(uuid, boolean, uuid, date) TO authenticated;

-- 3. Follow-ups go to a Champion's mentor first ----------------------------------------------
CREATE OR REPLACE FUNCTION public.check_missed_sessions()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p record;
  r record;
  v_run integer;
  v_first uuid;
  v_last uuid;
  v_team uuid;
  v_new integer := 0;
BEGIN
  IF auth.uid() IS NOT NULL AND public.current_staff_role() IS NULL THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;

  FOR p IN
    SELECT DISTINCT sa.player_id
    FROM public.session_attendance sa
    JOIN public.sessions s ON s.id = sa.session_id
    WHERE s.source = 'app' AND s.status IN ('closed', 'confirmed')
      AND sa.status = 'absent' AND s.session_date >= current_date - 60
  LOOP
    v_run := 0; v_first := NULL; v_last := NULL; v_team := NULL;
    -- Training and study time both count (brief).
    FOR r IN
      SELECT s.id, s.team_id, sa.status
      FROM public.session_attendance sa
      JOIN public.sessions s ON s.id = sa.session_id
      WHERE sa.player_id = p.player_id AND s.source = 'app' AND s.status IN ('closed', 'confirmed')
      ORDER BY s.session_date DESC, s.starts_at DESC NULLS LAST
      LIMIT 30
    LOOP
      EXIT WHEN r.status IN ('present', 'late');
      CONTINUE WHEN r.status = 'excused';
      v_run := v_run + 1;
      IF v_last IS NULL THEN v_last := r.id; v_team := r.team_id; END IF;
      v_first := r.id;
    END LOOP;

    IF v_run >= 2 THEN
      INSERT INTO public.player_alerts
        (kind, player_id, team_id, assigned_to, first_missed_session_id, last_missed_session_id, missed_count)
      SELECT 'missed_sessions', p.player_id, v_team,
             COALESCE(c.mentor_id, pl.mentor_id, t."mainCoachId"), v_first, v_last, v_run
      FROM public.players pl
      LEFT JOIN public.player_champions c ON c.player_id = pl.id AND c.active
      LEFT JOIN public.teams t ON t.id = v_team
      WHERE pl.id = p.player_id
      ON CONFLICT (player_id, kind, first_missed_session_id) DO UPDATE
        SET last_missed_session_id = EXCLUDED.last_missed_session_id,
            missed_count = EXCLUDED.missed_count
        WHERE public.player_alerts.status = 'open';
      IF FOUND THEN v_new := v_new + 1; END IF;
    END IF;
  END LOOP;
  RETURN v_new;
END;
$$;

REVOKE ALL ON FUNCTION public.check_missed_sessions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_missed_sessions() TO authenticated, service_role;
