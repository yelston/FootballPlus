-- 031: Monthly impact report (brief, Phase 1: "Staff and board view of attendance;
-- monthly impact report generated automatically").
-- One function works out a month from session_attendance (which holds every old record
-- too, through the 020 mirror). A monthly job saves last month's report so it never
-- changes afterwards. Admins, board and staff (role 'staff') can read it. Coaches can't.
-- Only totals: no names, so the board sees summaries, as the brief says. Champions figures
-- are counts only (for the President's Challenge report), never who.
-- Survey and wellbeing figures join this report in Phase 2.
-- Additive: one table, two functions, one monthly job (cheap: runs once a month).

CREATE TABLE IF NOT EXISTS public.monthly_reports (
  month date PRIMARY KEY CHECK (month = date_trunc('month', month)::date),
  data jsonb NOT NULL,
  generated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.monthly_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins, board and staff read reports" ON public.monthly_reports;
CREATE POLICY "Admins, board and staff read reports" ON public.monthly_reports
  FOR SELECT TO authenticated USING (public.has_staff_role(ARRAY['admin', 'board', 'staff']));
REVOKE ALL ON public.monthly_reports FROM anon, authenticated;
GRANT SELECT ON public.monthly_reports TO authenticated;

-- Work out one month (live). Months are Singapore calendar months.
CREATE OR REPLACE FUNCTION public.report_month(p_month date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_start date := date_trunc('month', p_month)::date;
  v_end date := (date_trunc('month', p_month) + interval '1 month')::date;  -- exclusive
  v_prev date := (date_trunc('month', p_month) - interval '1 month')::date;
  v_out jsonb;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_staff_role(ARRAY['admin', 'board', 'staff']) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;

  WITH att AS (
    SELECT s.id AS session_id, s.team_id, s.type, s.source, s.session_date, sa.player_id, sa.status, sa.method
    FROM public.sessions s
    JOIN public.session_attendance sa ON sa.session_id = s.id
    WHERE s.session_date >= v_prev AND s.session_date < v_end AND s.status <> 'cancelled'
  ),
  cur AS (SELECT * FROM att WHERE session_date >= v_start AND type <> 'study'),
  prev AS (SELECT * FROM att WHERE session_date < v_start AND type <> 'study'),
  study AS (SELECT * FROM att WHERE session_date >= v_start AND type = 'study'),
  team_rows AS (
    SELECT t.id, t.name,
      count(DISTINCT c.session_id) FILTER (WHERE c.status IN ('present', 'late')) AS sessions,
      count(DISTINCT c.player_id) FILTER (WHERE c.status IN ('present', 'late')) AS players,
      count(*) FILTER (WHERE c.status IN ('present', 'late')) AS checkins,
      count(*) FILTER (WHERE c.status = 'absent') AS absences,
      (SELECT count(*) FROM public.player_teams pt WHERE pt."teamId" = t.id) AS roster,
      (SELECT count(*) FILTER (WHERE p.status IN ('present', 'late')) FROM prev p WHERE p.team_id = t.id) AS prev_checkins
    FROM public.teams t
    LEFT JOIN cur c ON c.team_id = t.id
    GROUP BY t.id, t.name
  )
  SELECT jsonb_build_object(
    'month', v_start,
    'totals', (SELECT jsonb_build_object(
        'sessions', count(DISTINCT session_id) FILTER (WHERE status IN ('present', 'late')),
        'players', count(DISTINCT player_id) FILTER (WHERE status IN ('present', 'late')),
        'checkins', count(*) FILTER (WHERE status IN ('present', 'late')),
        'absences', count(*) FILTER (WHERE status = 'absent'),
        'excused', count(*) FILTER (WHERE status = 'excused'),
        'by_qr', count(*) FILTER (WHERE status IN ('present', 'late') AND method = 'qr'),
        'by_hand', count(*) FILTER (WHERE status IN ('present', 'late') AND method = 'coach_manual'),
        'old_app', count(*) FILTER (WHERE status IN ('present', 'late') AND method = 'legacy_import')
      ) FROM cur),
    'previous', (SELECT jsonb_build_object(
        'sessions', count(DISTINCT session_id) FILTER (WHERE status IN ('present', 'late')),
        'players', count(DISTINCT player_id) FILTER (WHERE status IN ('present', 'late')),
        'checkins', count(*) FILTER (WHERE status IN ('present', 'late')),
        'absences', count(*) FILTER (WHERE status = 'absent')
      ) FROM prev),
    'teams', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', id, 'name', name, 'sessions', sessions, 'players', players, 'checkins', checkins,
        'absences', absences, 'roster', roster, 'prev_checkins', prev_checkins) ORDER BY name)
      FROM team_rows WHERE sessions > 0 OR roster > 0), '[]'::jsonb),
    'new_players', (SELECT count(*) FROM public.players p
        WHERE COALESCE(p."dateJoined", (p."createdAt" AT TIME ZONE 'Asia/Singapore')::date) >= v_start
          AND COALESCE(p."dateJoined", (p."createdAt" AT TIME ZONE 'Asia/Singapore')::date) < v_end),
    'follow_ups', jsonb_build_object(
        'opened', (SELECT count(*) FROM public.player_alerts a
                   WHERE (a.created_at AT TIME ZONE 'Asia/Singapore')::date >= v_start
                     AND (a.created_at AT TIME ZONE 'Asia/Singapore')::date < v_end),
        'closed', (SELECT count(*) FROM public.player_alerts a
                   WHERE a.status = 'done'
                     AND (a.closed_at AT TIME ZONE 'Asia/Singapore')::date >= v_start
                     AND (a.closed_at AT TIME ZONE 'Asia/Singapore')::date < v_end),
        'open_now', (SELECT count(*) FROM public.player_alerts a WHERE a.status = 'open')),
    'champions', jsonb_build_object(
        'active', (SELECT count(*) FROM public.player_champions c
                   WHERE COALESCE(c.start_date, (c.created_at AT TIME ZONE 'Asia/Singapore')::date) < v_end
                     AND (c.active OR c.ended_on >= v_start)),
        'study_sessions', (SELECT count(DISTINCT session_id) FROM study),
        'study_checkins', (SELECT count(*) FROM study WHERE status IN ('present', 'late')),
        'study_absences', (SELECT count(*) FROM study WHERE status = 'absent'),
        'training_checkins', (SELECT count(*) FROM cur c
                              JOIN public.player_champions pc ON pc.player_id = c.player_id
                              WHERE c.status IN ('present', 'late'))),
    -- Still with us: of the players who came in this month last year, how many came
    -- at least once in the 3 months up to the end of this month.
    'retention', (
      WITH cohort AS (
        SELECT DISTINCT sa.player_id
        FROM public.session_attendance sa JOIN public.sessions s ON s.id = sa.session_id
        WHERE sa.status IN ('present', 'late') AND s.status <> 'cancelled'
          AND s.session_date >= (v_start - interval '1 year')::date AND s.session_date < (v_end - interval '1 year')::date
      )
      SELECT jsonb_build_object(
        'cohort', (SELECT count(*) FROM cohort),
        'still', (SELECT count(*) FROM cohort c WHERE EXISTS (
          SELECT 1 FROM public.session_attendance sa JOIN public.sessions s ON s.id = sa.session_id
          WHERE sa.player_id = c.player_id AND sa.status IN ('present', 'late') AND s.status <> 'cancelled'
            AND s.session_date >= (v_end - interval '3 months')::date AND s.session_date < v_end)))
    )
  ) INTO v_out;

  RETURN v_out;
END;
$$;
REVOKE ALL ON FUNCTION public.report_month(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_month(date) TO authenticated, service_role;

-- Save a month's report (the job runs it for last month; admins can re-run one).
CREATE OR REPLACE FUNCTION public.save_monthly_report(p_month date DEFAULT NULL)
RETURNS date
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_month date := date_trunc('month', COALESCE(p_month,
    ((now() AT TIME ZONE 'Asia/Singapore') - interval '1 month')::date))::date;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_staff_role(ARRAY['admin']) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.monthly_reports (month, data, generated_at)
  VALUES (v_month, public.report_month(v_month), now())
  ON CONFLICT (month) DO UPDATE SET data = EXCLUDED.data, generated_at = EXCLUDED.generated_at;
  RETURN v_month;
END;
$$;
REVOKE ALL ON FUNCTION public.save_monthly_report(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_monthly_report(date) TO authenticated, service_role;

-- Once a month: the 1st at 01:00 UTC (9:00 AM Singapore), for the month just ended.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'fp-monthly-report';
    PERFORM cron.schedule('fp-monthly-report', '0 1 1 * *', 'SELECT public.save_monthly_report()');
  END IF;
END $$;

-- Save the months so far this year, so the report page has history from day one.
DO $$
DECLARE m date;
BEGIN
  FOR m IN SELECT generate_series('2026-01-01'::date,
                                  ((now() AT TIME ZONE 'Asia/Singapore') - interval '1 month')::date,
                                  interval '1 month')::date
  LOOP
    PERFORM public.save_monthly_report(m);
  END LOOP;
END $$;
