-- 027: automatic absences (brief, Phase 1)
-- When a session ends, everyone on the team's roster who hasn't checked in is marked
-- absent (method 'auto'). The session moves to 'closed'; the coach confirms it with
-- one tap (confirm_session from 021) and can still fix anyone marked by mistake:
-- a coach check-in (staff_check_in, 026) turns an auto absence into present.
-- Session end = ends_at if a coach planned times, else checkin_closes_at (end of
-- day for sessions started by a scan), else midnight Singapore time.
-- Additive: widens one CHECK, adds one function and one scheduled job, and makes
-- confirm_session skip players already marked for that team on that day.

-- 1. Allow method 'auto' ------------------------------------------------------------
ALTER TABLE public.session_attendance DROP CONSTRAINT IF EXISTS session_attendance_method_check;
ALTER TABLE public.session_attendance ADD CONSTRAINT session_attendance_method_check
  CHECK (method IN ('qr', 'team_list', 'team_sheet', 'coach_manual', 'legacy_import', 'auto'));

-- 2. Close finished sessions ----------------------------------------------------------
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
BEGIN
  -- The scheduled job runs with no signed-in user. A signed-in caller must be staff.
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
      -- Skip anyone already marked for this team that day in another session
      -- (for example in the old attendance screen), so a day never counts twice.
      AND NOT EXISTS (
        SELECT 1 FROM public.session_attendance sa2
        JOIN public.sessions s2 ON s2.id = sa2.session_id
        WHERE sa2.player_id = pt."playerId" AND s2.team_id = r.team_id
          AND s2.session_date = r.session_date AND s2.id <> r.id
      )
    ON CONFLICT (session_id, player_id) DO NOTHING;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    v_total := v_total + v_rows;

    UPDATE public.sessions SET status = 'closed', updated_at = now() WHERE id = r.id;
  END LOOP;

  RETURN v_total;
END;
$$;

REVOKE ALL ON FUNCTION public.close_finished_sessions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.close_finished_sessions() TO authenticated, service_role;

-- 2b. Same skip in the coach's confirm (021), so confirming never double-counts a day.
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

  RETURN v_marked;
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_session(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_session(uuid) TO authenticated;

-- 3. Run it every 10 minutes ------------------------------------------------------------
-- (Supabase: pg_cron lives in pg_catalog. Re-running cron.schedule with the same name
-- updates the job instead of adding a second one.)
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
GRANT USAGE ON SCHEMA cron TO postgres;
SELECT cron.schedule('fp-close-finished-sessions', '*/10 * * * *', 'select public.close_finished_sessions()');
