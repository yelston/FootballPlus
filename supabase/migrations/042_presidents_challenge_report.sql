-- 042 President's Challenge report (Phase 2). Additive: one read-only function.
-- Brief: number of Champions, attendance at training and study time, survey change, children still
-- with us after a year, for any date range (the grant runs Aug 2026 to Jun 2028). Totals only, no names.
-- * Champions in range: flagged at any point between from and to (player_champions start/end;
--   start_date falls back to when the flag was set).
-- * Attendance: session_attendance (which also holds every old attendance record, from 020) for those
--   Champions, split into training (all non-study sessions) and study time. Attended = present or late.
-- * Survey change: each Champion's average 1-5 answer on 'pre' surveys vs 'post' surveys answered in
--   the range; only children with both count.
-- * Still with us after a year: Champions who started at least a year before 'to'; how many are still
--   flagged on 'to' and how many came to a session in the last 60 days of the range.
-- Admins only.

CREATE OR REPLACE FUNCTION public.presidents_challenge_report(p_from date, p_to date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v jsonb;
BEGIN
  IF NOT public.has_staff_role(ARRAY['admin']) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF p_from IS NULL OR p_to IS NULL OR p_to < p_from THEN
    RAISE EXCEPTION 'pick a start and end date' USING ERRCODE = '22023';
  END IF;

  WITH champs AS (
    SELECT c.player_id,
           COALESCE(c.start_date, (c.created_at AT TIME ZONE 'Asia/Singapore')::date) AS started,
           c.ended_on, c.active
    FROM public.player_champions c
  ),
  in_range AS (
    SELECT * FROM champs
    WHERE started <= p_to AND (ended_on IS NULL OR ended_on >= p_from)
  ),
  att AS (
    SELECT sa.player_id, s.type, sa.status
    FROM public.session_attendance sa
    JOIN public.sessions s ON s.id = sa.session_id
    JOIN in_range r ON r.player_id = sa.player_id
    WHERE s.session_date BETWEEN p_from AND p_to AND s.status <> 'cancelled'
      AND s.session_date >= r.started AND (r.ended_on IS NULL OR s.session_date <= r.ended_on)
  ),
  att_sum AS (
    SELECT (type = 'study') AS study,
           count(*) AS records,
           count(*) FILTER (WHERE status IN ('present', 'late')) AS attended,
           count(DISTINCT player_id) FILTER (WHERE status IN ('present', 'late')) AS children
    FROM att GROUP BY 1
  ),
  scores AS (
    SELECT r.player_id, s.kind, avg(a.scale_value) AS score
    FROM public.survey_responses r
    JOIN public.surveys s ON s.id = r.survey_id
    JOIN public.survey_answers a ON a.response_id = r.id
    JOIN in_range c ON c.player_id = r.player_id
    WHERE s.kind IN ('pre', 'post') AND a.scale_value IS NOT NULL
      AND (r.submitted_at AT TIME ZONE 'Asia/Singapore')::date BETWEEN p_from AND p_to
    GROUP BY r.player_id, s.kind
  ),
  paired AS (
    SELECT pre.player_id, pre.score AS pre, post.score AS post
    FROM scores pre JOIN scores post ON post.player_id = pre.player_id AND post.kind = 'post'
    WHERE pre.kind = 'pre'
  ),
  year_on AS (
    SELECT c.*,
           (c.ended_on IS NULL OR c.ended_on > p_to) AS still_flagged,
           EXISTS (SELECT 1 FROM public.session_attendance sa JOIN public.sessions s ON s.id = sa.session_id
                   WHERE sa.player_id = c.player_id AND sa.status IN ('present', 'late')
                     AND s.session_date BETWEEN p_to - 60 AND p_to) AS came_lately
    FROM champs c
    WHERE c.started <= p_to - interval '1 year'
  ),
  ages AS (
    SELECT CASE WHEN a < 8 THEN 'under 8' WHEN a < 10 THEN '8 to 9' WHEN a < 12 THEN '10 to 11' ELSE '12 and over' END AS band,
           count(*) AS n
    FROM (SELECT date_part('year', age(p_to, p.dob))::integer AS a
          FROM in_range r JOIN public.players p ON p.id = r.player_id) x
    GROUP BY 1
  )
  SELECT jsonb_build_object(
    'from', p_from, 'to', p_to,
    'champions', jsonb_build_object(
      'in_range', (SELECT count(*) FROM in_range),
      'started_in_range', (SELECT count(*) FROM in_range WHERE started >= p_from),
      'left_in_range', (SELECT count(*) FROM in_range WHERE ended_on BETWEEN p_from AND p_to),
      'on_end_date', (SELECT count(*) FROM in_range WHERE ended_on IS NULL OR ended_on > p_to),
      'by_age', COALESCE((SELECT jsonb_object_agg(band, n) FROM ages), '{}'::jsonb)),
    'training', COALESCE((SELECT jsonb_build_object('records', records, 'attended', attended, 'children', children,
                                                    'rate', round(100.0 * attended / NULLIF(records, 0), 1))
                          FROM att_sum WHERE NOT study),
                         jsonb_build_object('records', 0, 'attended', 0, 'children', 0, 'rate', null)),
    'study', COALESCE((SELECT jsonb_build_object('records', records, 'attended', attended, 'children', children,
                                                 'rate', round(100.0 * attended / NULLIF(records, 0), 1))
                       FROM att_sum WHERE study),
                      jsonb_build_object('records', 0, 'attended', 0, 'children', 0, 'rate', null)),
    'surveys', jsonb_build_object(
      'pre_answered', (SELECT count(*) FROM scores WHERE kind = 'pre'),
      'post_answered', (SELECT count(*) FROM scores WHERE kind = 'post'),
      'both', (SELECT count(*) FROM paired),
      'pre_average', (SELECT round(avg(pre), 2) FROM paired),
      'post_average', (SELECT round(avg(post), 2) FROM paired),
      'improved', (SELECT count(*) FROM paired WHERE post > pre),
      'same', (SELECT count(*) FROM paired WHERE post = pre),
      'lower', (SELECT count(*) FROM paired WHERE post < pre)),
    'retention', jsonb_build_object(
      'started_a_year_before', (SELECT count(*) FROM year_on),
      'still_flagged', (SELECT count(*) FROM year_on WHERE still_flagged),
      'came_in_last_60_days', (SELECT count(*) FROM year_on WHERE came_lately))
  ) INTO v;
  RETURN v;
END;
$$;
REVOKE ALL ON FUNCTION public.presidents_challenge_report(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.presidents_challenge_report(date, date) TO authenticated;
