-- 028: 2-missed-sessions alert (brief, Phase 1)
-- When a player is absent from 2 ended sessions in a row (training or study time),
-- the app opens a follow-up for the player's mentor. Players have a mentor_id (plan);
-- until one is set, the follow-up goes to the main coach of the team they missed.
-- One follow-up per run of misses: it is keyed by the first missed session, so more
-- misses in the same run don't add more, and a new run (after they come back) can.
-- Excused absences (a reason from a parent) don't count, as the brief's points rules
-- say a reason doesn't break a streak.
-- Additive: one column, one table, three functions; close_finished_sessions and
-- confirm_session (027) are re-created unchanged apart from calling the check.

-- 1. Mentor on the player profile -----------------------------------------------------
ALTER TABLE public.players ADD COLUMN IF NOT EXISTS mentor_id uuid REFERENCES public.users(id) ON DELETE SET NULL;

-- 2. Follow-ups -----------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.player_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL DEFAULT 'missed_sessions' CHECK (kind IN ('missed_sessions')),
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  team_id uuid REFERENCES public.teams(id) ON DELETE SET NULL,
  assigned_to uuid REFERENCES public.users(id) ON DELETE SET NULL,
  first_missed_session_id uuid REFERENCES public.sessions(id) ON DELETE SET NULL,
  last_missed_session_id uuid REFERENCES public.sessions(id) ON DELETE SET NULL,
  missed_count integer NOT NULL DEFAULT 2,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
  note text,
  closed_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS player_alerts_one_per_run
  ON public.player_alerts (player_id, kind, first_missed_session_id);
CREATE INDEX IF NOT EXISTS player_alerts_open ON public.player_alerts (assigned_to) WHERE status = 'open';

ALTER TABLE public.player_alerts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff see their follow-ups" ON public.player_alerts;
CREATE POLICY "Staff see their follow-ups" ON public.player_alerts
  FOR SELECT TO authenticated
  USING (
    assigned_to = auth.uid()
    OR public.has_staff_role(ARRAY['admin'])
    OR public.is_team_staff(team_id)
  );
-- No direct writes: follow-ups are opened by check_missed_sessions() and closed by close_player_alert().
REVOKE ALL ON public.player_alerts FROM anon;
GRANT SELECT ON public.player_alerts TO authenticated;

-- 3. The check ------------------------------------------------------------------------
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

  -- Only players with an absence in an ended session in the last 60 days need a look.
  FOR p IN
    SELECT DISTINCT sa.player_id
    FROM public.session_attendance sa
    JOIN public.sessions s ON s.id = sa.session_id
    WHERE s.source = 'app' AND s.status IN ('closed', 'confirmed')
      AND sa.status = 'absent' AND s.session_date >= current_date - 60
  LOOP
    v_run := 0; v_first := NULL; v_last := NULL; v_team := NULL;
    -- Walk back from the newest ended session until they were there.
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
             COALESCE(pl.mentor_id, t."mainCoachId"), v_first, v_last, v_run
      FROM public.players pl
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

-- 4. Close a follow-up (the mentor, the team's staff or an admin) -----------------------
CREATE OR REPLACE FUNCTION public.close_player_alert(p_alert_id uuid, p_note text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_alert public.player_alerts%ROWTYPE;
BEGIN
  SELECT * INTO v_alert FROM public.player_alerts WHERE id = p_alert_id FOR UPDATE;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT (
    v_alert.assigned_to = auth.uid()
    OR public.has_staff_role(ARRAY['admin'])
    OR COALESCE(public.is_team_staff(v_alert.team_id), false)
  ) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  UPDATE public.player_alerts
  SET status = 'done', note = nullif(trim(p_note), ''), closed_by = auth.uid(), closed_at = now()
  WHERE id = p_alert_id;
END;
$$;

REVOKE ALL ON FUNCTION public.close_player_alert(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.close_player_alert(uuid, text) TO authenticated;

-- 5. Run the check whenever absences are recorded -----------------------------------------
CREATE OR REPLACE FUNCTION public.close_finished_sessions()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
  v_rows integer;
  v_total integer := 0;
  v_closed integer := 0;
BEGIN
  IF auth.uid() IS NOT NULL AND public.current_staff_role() IS NULL THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;

  FOR r IN
    SELECT s.id, s.team_id, s.session_date
    FROM public.sessions s
    WHERE s.source = 'app'
      AND s.status IN ('scheduled', 'open')
      AND s.team_id IS NOT NULL
      AND COALESCE(s.ends_at, s.checkin_closes_at,
                   ((s.session_date + 1)::timestamp AT TIME ZONE 'Asia/Singapore')) <= now()
    FOR UPDATE SKIP LOCKED
  LOOP
    INSERT INTO public.session_attendance (session_id, player_id, status, method)
    SELECT r.id, pt."playerId", 'absent', 'auto'
    FROM public.player_teams pt
    WHERE pt."teamId" = r.team_id
      AND NOT EXISTS (
        SELECT 1 FROM public.session_attendance sa2
        JOIN public.sessions s2 ON s2.id = sa2.session_id
        WHERE sa2.player_id = pt."playerId" AND s2.team_id = r.team_id
          AND s2.session_date = r.session_date AND s2.id <> r.id
      )
    ON CONFLICT (session_id, player_id) DO NOTHING;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    v_total := v_total + v_rows;
    v_closed := v_closed + 1;

    UPDATE public.sessions SET status = 'closed', updated_at = now() WHERE id = r.id;
  END LOOP;

  IF v_closed > 0 THEN
    PERFORM public.check_missed_sessions();
  END IF;
  RETURN v_total;
END;
$$;

CREATE OR REPLACE FUNCTION public.confirm_session(p_session_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_team uuid;
  v_date date;
  v_marked integer;
BEGIN
  SELECT s.team_id, s.session_date INTO v_team, v_date FROM public.sessions s
  WHERE s.id = p_session_id AND s.source = 'app' AND s.status <> 'cancelled';
  IF NOT FOUND OR NOT public.is_team_staff(v_team) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.session_attendance (session_id, player_id, status, method, recorded_by)
  SELECT p_session_id, pt."playerId", 'absent', 'coach_manual', auth.uid()
  FROM public.player_teams pt
  WHERE pt."teamId" = v_team
    AND NOT EXISTS (
      SELECT 1 FROM public.session_attendance sa2
      JOIN public.sessions s2 ON s2.id = sa2.session_id
      WHERE sa2.player_id = pt."playerId" AND s2.team_id = v_team
        AND s2.session_date = v_date AND s2.id <> p_session_id
    )
  ON CONFLICT (session_id, player_id) DO NOTHING;
  GET DIAGNOSTICS v_marked = ROW_COUNT;

  UPDATE public.sessions
  SET status = 'confirmed', confirmed_by = auth.uid(), confirmed_at = now()
  WHERE id = p_session_id;

  PERFORM public.check_missed_sessions();
  RETURN v_marked;
END;
$$;
