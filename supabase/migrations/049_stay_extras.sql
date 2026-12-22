-- 049: STAY in the Game extras (brief, STAY section), simple version approved by Elston 22 Dec.
-- Part 1, windows and window awards:
--   * The programme lead enters each window: start, match days, finals day and the award level
--     (80% by default; 60% is planned for Window 3).
--   * Window awards, worked out by the app: every STAY player who attended the level of that window's
--     sessions (weekly sessions in the 6 weeks before match day 1, match days and finals day) or took a
--     role, for certificates and badges; and the Grand Finale list (level reached in every window that year).
--   * "My STAY": each player sees their own progress ("7 of 9 sessions, 80% needed"). No ranking.
-- Counts come from QR / hand check-ins at STAY teams' sessions and the role log; staff only confirm.
-- Additive: one table, new functions.

-- 1. Windows -----------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.stay_windows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label text NOT NULL CHECK (length(label) BETWEEN 1 AND 60),
  starts_on date NOT NULL,                        -- registration / window start
  match_days date[] NOT NULL DEFAULT '{}',        -- league match days, first one = match day 1
  finals_on date,                                 -- finals day
  award_level integer NOT NULL DEFAULT 80 CHECK (award_level BETWEEN 10 AND 100),
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (finals_on IS NULL OR finals_on >= starts_on)
);

ALTER TABLE public.stay_windows ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.stay_windows FROM anon, authenticated;
GRANT SELECT ON public.stay_windows TO authenticated;
DROP POLICY IF EXISTS "Signed-in users read STAY windows" ON public.stay_windows;
CREATE POLICY "Signed-in users read STAY windows" ON public.stay_windows FOR SELECT TO authenticated USING (true);

-- Save a window (new when p_id is NULL). STAY lead or admin.
CREATE OR REPLACE FUNCTION public.save_stay_window(p_id uuid, p_label text, p_starts_on date, p_match_days date[],
                                                   p_finals_on date, p_award_level integer)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_days date[];
  v_id uuid;
BEGIN
  IF NOT public.is_stay_lead() THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF p_starts_on IS NULL OR NULLIF(btrim(COALESCE(p_label, '')), '') IS NULL THEN
    RAISE EXCEPTION 'give the window a name and a start date' USING ERRCODE = '22023';
  END IF;
  SELECT COALESCE(array_agg(DISTINCT d ORDER BY d), '{}') INTO v_days FROM unnest(COALESCE(p_match_days, '{}')) d WHERE d IS NOT NULL;
  IF EXISTS (SELECT 1 FROM unnest(v_days) d WHERE d < p_starts_on) THEN
    RAISE EXCEPTION 'match days must be on or after the start date' USING ERRCODE = '22023';
  END IF;
  IF p_finals_on IS NOT NULL AND (p_finals_on < p_starts_on OR EXISTS (SELECT 1 FROM unnest(v_days) d WHERE d > p_finals_on)) THEN
    RAISE EXCEPTION 'finals day must come after the match days' USING ERRCODE = '22023';
  END IF;
  IF p_award_level IS NULL OR p_award_level NOT BETWEEN 10 AND 100 THEN
    RAISE EXCEPTION 'award level must be 10 to 100%%' USING ERRCODE = '22023';
  END IF;
  IF p_id IS NULL THEN
    INSERT INTO public.stay_windows (label, starts_on, match_days, finals_on, award_level, created_by)
    VALUES (left(btrim(p_label), 60), p_starts_on, v_days, p_finals_on, p_award_level, auth.uid())
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.stay_windows
    SET label = left(btrim(p_label), 60), starts_on = p_starts_on, match_days = v_days, finals_on = p_finals_on,
        award_level = p_award_level
    WHERE id = p_id RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'window not found' USING ERRCODE = '22023'; END IF;
  END IF;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.save_stay_window(uuid, text, date, date[], date, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_stay_window(uuid, text, date, date[], date, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_stay_window(p_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_stay_lead() THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.stay_windows WHERE id = p_id;
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.delete_stay_window(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_stay_window(uuid) TO authenticated;

-- 2. Progress, worked out from attendance ------------------------------------------------------
-- Is this date one of the window's counted session days?
--   weekly sessions in the 6 weeks before match day 1, any match day, finals day.
CREATE OR REPLACE FUNCTION public.stay_window_counts(w public.stay_windows, p_date date)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT (cardinality(w.match_days) > 0 AND p_date >= w.match_days[1] - 42 AND p_date < w.match_days[1])
      OR p_date = ANY (w.match_days)
      OR p_date = w.finals_on
$$;

-- Every STAY player's progress in one window (internal: callers check who may see it).
-- sessions = counted sessions held so far at the player's STAY team(s) (not cancelled, not in the future);
-- attended = present or late at those.
CREATE OR REPLACE FUNCTION public.stay_window_rows(p_window_id uuid)
RETURNS TABLE (player_id uuid, name text, first_name text, team_id uuid, team_name text,
               sessions integer, attended integer, needed integer, roles integer, reached boolean, award boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH w AS (SELECT * FROM public.stay_windows WHERE id = p_window_id),
  today AS (SELECT (now() AT TIME ZONE 'Asia/Singapore')::date AS d),
  sp AS (
    SELECT DISTINCT ON (p.id) p.id, p."firstName", COALESCE(NULLIF(btrim(p."preferredName"), ''), p."firstName") AS shown,
           p."lastName", t.id AS team_id, t.name AS team_name
    FROM public.player_teams pt
    JOIN public.teams t ON t.id = pt."teamId" AND t.is_stay
    JOIN public.players p ON p.id = pt."playerId"
    ORDER BY p.id, t.name
  ),
  ses AS (
    SELECT s.id, s.team_id FROM public.sessions s, w, today
    WHERE s.status <> 'cancelled' AND s.session_date <= today.d AND public.stay_window_counts(w, s.session_date)
      AND s.team_id IN (SELECT id FROM public.teams WHERE is_stay)
  ),
  per AS (
    SELECT sp.id,
           (SELECT count(*) FROM ses JOIN public.player_teams pt ON pt."teamId" = ses.team_id AND pt."playerId" = sp.id)::int AS sessions,
           (SELECT count(*) FROM ses JOIN public.session_attendance a ON a.session_id = ses.id
            WHERE a.player_id = sp.id AND a.status IN ('present', 'late'))::int AS attended,
           (SELECT count(*) FROM public.role_log r, w
            WHERE r.player_id = sp.id AND r.started_on BETWEEN w.starts_on AND COALESCE(w.finals_on, w.starts_on + 120))::int AS roles
    FROM sp
  )
  SELECT sp.id, sp.shown || ' ' || sp."lastName", sp.shown, sp.team_id, sp.team_name,
         per.sessions, per.attended, ceil(per.sessions * w.award_level / 100.0)::int,
         per.roles,
         per.sessions > 0 AND per.attended * 100 >= per.sessions * w.award_level,
         (per.sessions > 0 AND per.attended * 100 >= per.sessions * w.award_level) OR per.roles > 0
  FROM sp JOIN per ON per.id = sp.id CROSS JOIN w
  ORDER BY sp.team_name, 2
$$;
REVOKE ALL ON FUNCTION public.stay_window_rows(uuid) FROM PUBLIC, anon, authenticated;

-- Staff: the awards list for a window.
CREATE OR REPLACE FUNCTION public.stay_window_awards(p_window_id uuid)
RETURNS TABLE (player_id uuid, name text, team_name text, sessions integer, attended integer, needed integer,
               roles integer, reached boolean, award boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.player_id, r.name, r.team_name, r.sessions, r.attended, r.needed, r.roles, r.reached, r.award
  FROM public.stay_window_rows(p_window_id) r
  WHERE public.is_staff()
$$;
REVOKE ALL ON FUNCTION public.stay_window_awards(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stay_window_awards(uuid) TO authenticated;

-- Staff: Grand Finale list. Players who reached the level in every window of that year (needs 1+ windows).
CREATE OR REPLACE FUNCTION public.stay_grand_finale(p_year integer)
RETURNS TABLE (player_id uuid, name text, team_name text, windows integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH ws AS (SELECT id FROM public.stay_windows WHERE extract(year FROM starts_on)::int = p_year),
  r AS (SELECT w.id AS window_id, x.* FROM ws w CROSS JOIN LATERAL public.stay_window_rows(w.id) x)
  SELECT r.player_id, min(r.name), min(r.team_name), count(*)::int
  FROM r
  WHERE public.is_staff()
  GROUP BY r.player_id
  HAVING bool_and(r.reached) AND count(*) = (SELECT count(*) FROM ws) AND count(*) > 0
  ORDER BY 3, 2
$$;
REVOKE ALL ON FUNCTION public.stay_grand_finale(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stay_grand_finale(integer) TO authenticated;

-- Family ("My STAY"): each of the family's STAY players in the current window (or the latest one that
-- has started). Their own numbers only; nobody else's.
CREATE OR REPLACE FUNCTION public.family_stay_progress()
RETURNS TABLE (player_id uuid, first_name text, window_label text, finals_on date, sessions integer, attended integer,
               needed integer, award_level integer, roles integer, reached boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH w AS (
    SELECT * FROM public.stay_windows
    WHERE starts_on <= (now() AT TIME ZONE 'Asia/Singapore')::date
    ORDER BY starts_on DESC LIMIT 1
  ),
  mine AS (SELECT DISTINCT fl.player_id FROM public.family_links fl
           WHERE fl.family_user_id = auth.uid() AND fl.status = 'confirmed' AND fl.player_id IS NOT NULL)
  SELECT r.player_id, r.first_name, w.label, w.finals_on, r.sessions, r.attended, r.needed, w.award_level, r.roles, r.reached
  FROM w CROSS JOIN LATERAL public.stay_window_rows(w.id) r
  WHERE r.player_id IN (SELECT player_id FROM mine)
$$;
REVOKE ALL ON FUNCTION public.family_stay_progress() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.family_stay_progress() TO authenticated;

-- =====================================================================================================
-- Part 2, shout-outs: staff enter them on one simple screen (brief's Window 2 version): a player and a
-- reason from a fixed list, no free text. +1 personal point (rule shout_out). Shows on the team page.
-- The STAY lead can hide one; points are never taken away.
INSERT INTO public.point_rules (key, label, points, kind, sort_order)
VALUES ('shout_out', 'STAY shout-out', 1, 'auto', 12)
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.stay_shoutouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  team_id uuid REFERENCES public.teams(id) ON DELETE SET NULL,
  reason text NOT NULL CHECK (reason IN ('helped_teammate', 'checked_on_someone', 'encouraged_others', 'welcomed_new_player',
                                         'stayed_calm', 'fair_play')),
  given_on date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Singapore')::date,
  hidden boolean NOT NULL DEFAULT false,
  given_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS stay_shoutouts_team ON public.stay_shoutouts (team_id, given_on DESC);

ALTER TABLE public.stay_shoutouts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.stay_shoutouts FROM anon, authenticated;
GRANT SELECT ON public.stay_shoutouts TO authenticated;
DROP POLICY IF EXISTS "Staff read shout-outs" ON public.stay_shoutouts;
CREATE POLICY "Staff read shout-outs" ON public.stay_shoutouts FOR SELECT TO authenticated USING (public.is_staff());

CREATE OR REPLACE FUNCTION public.give_shoutout(p_player_id uuid, p_reason text, p_given_on date DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_team uuid;
  v_id uuid;
  v_pts integer;
  v_day date := COALESCE(p_given_on, (now() AT TIME ZONE 'Asia/Singapore')::date);
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF p_reason IS NULL OR p_reason NOT IN ('helped_teammate', 'checked_on_someone', 'encouraged_others', 'welcomed_new_player',
                                           'stayed_calm', 'fair_play') THEN
    RAISE EXCEPTION 'pick a reason from the list' USING ERRCODE = '22023';
  END IF;
  SELECT t.id INTO v_team FROM public.player_teams pt JOIN public.teams t ON t.id = pt."teamId"
  WHERE pt."playerId" = p_player_id AND t.is_stay ORDER BY t.name LIMIT 1;
  IF v_team IS NULL THEN
    RAISE EXCEPTION 'shout-outs are for players in a STAY team' USING ERRCODE = '22023';
  END IF;
  IF v_day > (now() AT TIME ZONE 'Asia/Singapore')::date OR v_day < (now() AT TIME ZONE 'Asia/Singapore')::date - 30 THEN
    RAISE EXCEPTION 'pick a day in the last 30 days' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.stay_shoutouts (player_id, team_id, reason, given_on, given_by)
  VALUES (p_player_id, v_team, p_reason, v_day, auth.uid())
  RETURNING id INTO v_id;
  SELECT points INTO v_pts FROM public.point_rules WHERE key = 'shout_out' AND active;
  IF v_pts IS NOT NULL THEN
    INSERT INTO public.point_awards (player_id, rule_key, points, note, source_ref, awarded_by, awarded_on)
    VALUES (p_player_id, 'shout_out', v_pts, 'STAY shout-out', 'shout:' || v_id, auth.uid(), v_day)
    ON CONFLICT (player_id, rule_key, source_ref) DO NOTHING;
  END IF;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.give_shoutout(uuid, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.give_shoutout(uuid, text, date) TO authenticated;

CREATE OR REPLACE FUNCTION public.hide_shoutout(p_id uuid, p_hidden boolean)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_stay_lead() THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  UPDATE public.stay_shoutouts SET hidden = COALESCE(p_hidden, true) WHERE id = p_id;
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.hide_shoutout(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hide_shoutout(uuid, boolean) TO authenticated;

-- =====================================================================================================
-- Part 3, captain votes: when the lead opens voting for a window, each STAY captain (a player with a
-- captain role in the log during the window) votes in the family app for best STAY buddy and best
-- teammate: one vote per award, for a STAY player other than themselves. Staff see the totals.
ALTER TABLE public.stay_windows ADD COLUMN IF NOT EXISTS votes_open boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.stay_votes (
  window_id uuid NOT NULL REFERENCES public.stay_windows(id) ON DELETE CASCADE,
  award text NOT NULL CHECK (award IN ('best_buddy', 'best_teammate')),
  voter_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  nominee_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  voted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (window_id, award, voter_id),
  CHECK (voter_id <> nominee_id)
);
ALTER TABLE public.stay_votes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.stay_votes FROM anon, authenticated;
GRANT SELECT ON public.stay_votes TO authenticated;
DROP POLICY IF EXISTS "STAY lead reads votes" ON public.stay_votes;
CREATE POLICY "STAY lead reads votes" ON public.stay_votes FOR SELECT TO authenticated USING (public.is_stay_lead());

CREATE OR REPLACE FUNCTION public.set_stay_votes_open(p_window_id uuid, p_open boolean)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_stay_lead() THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  UPDATE public.stay_windows SET votes_open = COALESCE(p_open, false) WHERE id = p_window_id;
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.set_stay_votes_open(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_stay_votes_open(uuid, boolean) TO authenticated;

-- Is this player a STAY captain in this window?
CREATE OR REPLACE FUNCTION public.stay_is_captain(p_player_id uuid, p_window_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.role_log r JOIN public.stay_windows w ON w.id = p_window_id
    WHERE r.player_id = p_player_id AND r.role_key = 'captain'
      AND r.started_on <= COALESCE(w.finals_on, w.starts_on + 120)
      AND (r.ended_on IS NULL OR r.ended_on >= w.starts_on))
$$;
REVOKE ALL ON FUNCTION public.stay_is_captain(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Family app: the ballots their captain children can fill in, with the STAY players to choose from.
CREATE OR REPLACE FUNCTION public.family_stay_ballots()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'window_id', w.id, 'window_label', w.label, 'voter_id', k.player_id, 'voter_name', p."firstName",
    'votes', COALESCE((SELECT jsonb_object_agg(v.award, v.nominee_id) FROM public.stay_votes v
                       WHERE v.window_id = w.id AND v.voter_id = k.player_id), '{}'::jsonb),
    'players', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'team', x.team) ORDER BY x.team, x.name), '[]'::jsonb)
                FROM (SELECT DISTINCT ON (op.id) op.id,
                             COALESCE(NULLIF(btrim(op."preferredName"), ''), op."firstName") || ' ' || left(op."lastName", 1) AS name,
                             t.name AS team
                      FROM public.player_teams pt JOIN public.teams t ON t.id = pt."teamId" AND t.is_stay
                      JOIN public.players op ON op.id = pt."playerId"
                      WHERE op.id <> k.player_id ORDER BY op.id, t.name) x)
  )), '[]'::jsonb)
  FROM (SELECT DISTINCT fl.player_id FROM public.family_links fl
        WHERE fl.family_user_id = auth.uid() AND fl.status = 'confirmed' AND fl.player_id IS NOT NULL) k
  JOIN public.players p ON p.id = k.player_id
  JOIN public.stay_windows w ON w.votes_open
  WHERE public.stay_is_captain(k.player_id, w.id)
$$;
REVOKE ALL ON FUNCTION public.family_stay_ballots() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.family_stay_ballots() TO authenticated;

CREATE OR REPLACE FUNCTION public.cast_stay_vote(p_window_id uuid, p_award text, p_voter_id uuid, p_nominee_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_family_of(p_voter_id) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.stay_windows WHERE id = p_window_id AND votes_open) THEN
    RAISE EXCEPTION 'voting is closed' USING ERRCODE = '22023';
  END IF;
  IF NOT public.stay_is_captain(p_voter_id, p_window_id) THEN
    RAISE EXCEPTION 'only captains vote' USING ERRCODE = '42501';
  END IF;
  IF p_award NOT IN ('best_buddy', 'best_teammate') THEN
    RAISE EXCEPTION 'unknown award' USING ERRCODE = '22023';
  END IF;
  IF p_nominee_id = p_voter_id OR NOT EXISTS (
       SELECT 1 FROM public.player_teams pt JOIN public.teams t ON t.id = pt."teamId" AND t.is_stay WHERE pt."playerId" = p_nominee_id) THEN
    RAISE EXCEPTION 'pick another STAY player' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.stay_votes (window_id, award, voter_id, nominee_id)
  VALUES (p_window_id, p_award, p_voter_id, p_nominee_id)
  ON CONFLICT (window_id, award, voter_id) DO UPDATE SET nominee_id = EXCLUDED.nominee_id, voted_at = now();
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.cast_stay_vote(uuid, text, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cast_stay_vote(uuid, text, uuid, uuid) TO authenticated;

-- Staff: totals per award (who votes for whom stays private).
CREATE OR REPLACE FUNCTION public.stay_vote_totals(p_window_id uuid)
RETURNS TABLE (award text, player_id uuid, name text, team_name text, votes integer, captains integer, voted integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH caps AS (SELECT count(DISTINCT r.player_id)::int AS n FROM public.role_log r
                WHERE r.role_key = 'captain' AND public.stay_is_captain(r.player_id, p_window_id))
  SELECT v.award, v.nominee_id,
         COALESCE(NULLIF(btrim(p."preferredName"), ''), p."firstName") || ' ' || p."lastName",
         (SELECT t.name FROM public.player_teams pt JOIN public.teams t ON t.id = pt."teamId" AND t.is_stay
          WHERE pt."playerId" = v.nominee_id ORDER BY t.name LIMIT 1),
         count(*)::int, (SELECT n FROM caps),
         (SELECT count(DISTINCT voter_id)::int FROM public.stay_votes x WHERE x.window_id = p_window_id AND x.award = v.award)
  FROM public.stay_votes v JOIN public.players p ON p.id = v.nominee_id
  WHERE v.window_id = p_window_id AND public.is_staff()
  GROUP BY v.award, v.nominee_id, p."preferredName", p."firstName", p."lastName"
  ORDER BY v.award, 5 DESC, 3
$$;
REVOKE ALL ON FUNCTION public.stay_vote_totals(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stay_vote_totals(uuid) TO authenticated;

-- =====================================================================================================
-- Part 4, STAY team points for a window, counted from records the app already holds:
--   +1 per match day: opening huddle and closing reflection both ticked by staff.
--   +2: 5 or more players each attend 3+ weekly sessions in the 6 weeks before match day 1.
--   +3 / +1: 80%+ / 50-79% of the squad completed both wellbeing checks (joining, and finals day:
--        a check from 7 days before finals day to 14 days after). Completion only, never answers.
--   +1 each, up to 2: new friends (players whose get-started session at this team fell in the window).
CREATE TABLE IF NOT EXISTS public.stay_huddles (
  window_id uuid NOT NULL REFERENCES public.stay_windows(id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  match_date date NOT NULL,
  huddle boolean NOT NULL DEFAULT false,
  reflection boolean NOT NULL DEFAULT false,
  ticked_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (window_id, team_id, match_date)
);
ALTER TABLE public.stay_huddles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.stay_huddles FROM anon, authenticated;
GRANT SELECT ON public.stay_huddles TO authenticated;
DROP POLICY IF EXISTS "Staff read huddles" ON public.stay_huddles;
CREATE POLICY "Staff read huddles" ON public.stay_huddles FOR SELECT TO authenticated USING (public.is_staff());

CREATE OR REPLACE FUNCTION public.tick_stay_huddle(p_window_id uuid, p_team_id uuid, p_match_date date,
                                                   p_huddle boolean, p_reflection boolean)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.stay_windows WHERE id = p_window_id AND p_match_date = ANY (match_days)) THEN
    RAISE EXCEPTION 'that isn''t one of the window''s match days' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.teams WHERE id = p_team_id AND is_stay) THEN
    RAISE EXCEPTION 'pick a STAY team' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.stay_huddles (window_id, team_id, match_date, huddle, reflection, ticked_by)
  VALUES (p_window_id, p_team_id, p_match_date, COALESCE(p_huddle, false), COALESCE(p_reflection, false), auth.uid())
  ON CONFLICT (window_id, team_id, match_date) DO UPDATE
  SET huddle = EXCLUDED.huddle, reflection = EXCLUDED.reflection, ticked_by = EXCLUDED.ticked_by, updated_at = now();
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.tick_stay_huddle(uuid, uuid, date, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tick_stay_huddle(uuid, uuid, date, boolean, boolean) TO authenticated;

-- One team's points in one window, with the detail a team sees (internal).
CREATE OR REPLACE FUNCTION public.stay_team_json(p_window_id uuid, p_team_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  w public.stay_windows%ROWTYPE;
  v_today date := (now() AT TIME ZONE 'Asia/Singapore')::date;
  v_huddles jsonb;
  v_huddle_pts integer;
  v_weekly jsonb;
  v_reached integer;
  v_squad integer;
  v_done integer;
  v_todo jsonb;
  v_survey_pts integer;
  v_friends jsonb;
  v_friend_pts integer;
BEGIN
  SELECT * INTO w FROM public.stay_windows WHERE id = p_window_id;
  IF NOT FOUND THEN RETURN NULL; END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('date', d, 'huddle', COALESCE(h.huddle, false),
                                               'reflection', COALESCE(h.reflection, false)) ORDER BY d), '[]'::jsonb),
         count(*) FILTER (WHERE h.huddle AND h.reflection)::int
  INTO v_huddles, v_huddle_pts
  FROM unnest(w.match_days) d
  LEFT JOIN public.stay_huddles h ON h.window_id = w.id AND h.team_id = p_team_id AND h.match_date = d;

  -- Weekly sessions before match day 1, per squad player.
  WITH squad AS (
    SELECT p.id, COALESCE(NULLIF(btrim(p."preferredName"), ''), p."firstName") AS name
    FROM public.player_teams pt JOIN public.players p ON p.id = pt."playerId" WHERE pt."teamId" = p_team_id
  ), cnt AS (
    SELECT s.id, s.name, (SELECT count(*) FROM public.session_attendance a JOIN public.sessions ss ON ss.id = a.session_id
                          WHERE a.player_id = s.id AND a.status IN ('present', 'late') AND ss.status <> 'cancelled'
                            AND ss.team_id = p_team_id AND cardinality(w.match_days) > 0
                            AND ss.session_date >= w.match_days[1] - 42 AND ss.session_date < w.match_days[1])::int AS n
    FROM squad s
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object('name', name, 'sessions', n) ORDER BY n DESC, name), '[]'::jsonb),
         count(*) FILTER (WHERE n >= 3)::int, count(*)::int
  INTO v_weekly, v_reached, v_squad
  FROM cnt;

  -- Both wellbeing checks done.
  WITH squad AS (
    SELECT p.id, COALESCE(NULLIF(btrim(p."preferredName"), ''), p."firstName") AS name
    FROM public.player_teams pt JOIN public.players p ON p.id = pt."playerId" WHERE pt."teamId" = p_team_id
  ), st AS (
    SELECT s.name,
           EXISTS (SELECT 1 FROM public.wemwbs_checks c WHERE c.player_id = s.id
                   AND c.taken_on <= COALESCE(w.finals_on, v_today)) AS joining,
           w.finals_on IS NOT NULL AND EXISTS (SELECT 1 FROM public.wemwbs_checks c WHERE c.player_id = s.id
                   AND c.taken_on BETWEEN w.finals_on - 7 AND w.finals_on + 14) AS finals
    FROM squad s
  )
  SELECT count(*) FILTER (WHERE joining AND finals)::int,
         COALESCE(jsonb_agg(name ORDER BY name) FILTER (WHERE NOT (joining AND finals)), '[]'::jsonb)
  INTO v_done, v_todo FROM st;
  v_survey_pts := CASE WHEN v_squad = 0 THEN 0
                       WHEN v_done * 100 >= v_squad * 80 THEN 3
                       WHEN v_done * 100 >= v_squad * 50 THEN 1 ELSE 0 END;

  -- New friends: get-started at a session of this team inside the window.
  SELECT COALESCE(jsonb_agg(COALESCE(NULLIF(btrim(p."preferredName"), ''), p."firstName") ORDER BY g.started_on), '[]'::jsonb)
  INTO v_friends
  FROM public.stay_get_started g
  JOIN public.players p ON p.id = g.player_id
  JOIN public.player_teams pt ON pt."playerId" = p.id AND pt."teamId" = p_team_id
  WHERE g.started_on BETWEEN w.starts_on AND COALESCE(w.finals_on, w.starts_on + 120);
  v_friend_pts := LEAST(2, jsonb_array_length(v_friends));

  RETURN jsonb_build_object(
    'window_id', w.id, 'window_label', w.label, 'team_id', p_team_id,
    'team_name', (SELECT name FROM public.teams WHERE id = p_team_id),
    'total', v_huddle_pts + CASE WHEN v_reached >= 5 THEN 2 ELSE 0 END + v_survey_pts + v_friend_pts,
    'huddles', jsonb_build_object('points', v_huddle_pts, 'days', v_huddles),
    'weekly', jsonb_build_object('points', CASE WHEN v_reached >= 5 THEN 2 ELSE 0 END, 'reached', v_reached,
                                 'fixed', cardinality(w.match_days) > 0 AND v_today >= w.match_days[1], 'players', v_weekly),
    'surveys', jsonb_build_object('points', v_survey_pts, 'done', v_done, 'squad', v_squad, 'todo', v_todo),
    'friends', jsonb_build_object('points', v_friend_pts, 'names', v_friends),
    'shoutouts', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                   'id', so.id, 'name', COALESCE(NULLIF(btrim(p."preferredName"), ''), p."firstName"), 'reason', so.reason,
                   'given_on', so.given_on, 'hidden', so.hidden) ORDER BY so.given_on DESC, so.created_at DESC)
                 FROM public.stay_shoutouts so JOIN public.players p ON p.id = so.player_id
                 WHERE so.team_id = p_team_id
                   AND so.given_on BETWEEN w.starts_on AND COALESCE(w.finals_on, w.starts_on + 120)), '[]'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.stay_team_json(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Staff: every STAY team for a window.
CREATE OR REPLACE FUNCTION public.stay_team_points(p_window_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((SELECT jsonb_agg(public.stay_team_json(p_window_id, t.id) ORDER BY t.name)
                   FROM public.teams t WHERE t.is_stay), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.stay_team_points(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stay_team_points(uuid) TO authenticated;

-- Family: their STAY player's team page for the current window (hidden shout-outs left out).
CREATE OR REPLACE FUNCTION public.family_stay_team(p_player_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_w uuid;
  v_team uuid;
  v jsonb;
BEGIN
  IF NOT public.is_family_of(p_player_id) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  SELECT id INTO v_w FROM public.stay_windows WHERE starts_on <= (now() AT TIME ZONE 'Asia/Singapore')::date
  ORDER BY starts_on DESC LIMIT 1;
  SELECT t.id INTO v_team FROM public.player_teams pt JOIN public.teams t ON t.id = pt."teamId"
  WHERE pt."playerId" = p_player_id AND t.is_stay ORDER BY t.name LIMIT 1;
  IF v_w IS NULL OR v_team IS NULL THEN RETURN NULL; END IF;
  v := public.stay_team_json(v_w, v_team);
  RETURN jsonb_set(v, '{shoutouts}', COALESCE((SELECT jsonb_agg(x) FROM jsonb_array_elements(v->'shoutouts') x
                                               WHERE NOT (x->>'hidden')::boolean), '[]'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.family_stay_team(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.family_stay_team(uuid) TO authenticated;

-- =====================================================================================================
-- Part 5, impact dashboard. Staff see group figures only (no names, no scores per player).
-- The anonymised export (STAY lead / admin only) has one row per player under a code, never a name.
CREATE OR REPLACE FUNCTION public.stay_impact()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Singapore')::date;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN (
    WITH sp AS (SELECT DISTINCT pt."playerId" AS id FROM public.player_teams pt JOIN public.teams t ON t.id = pt."teamId" WHERE t.is_stay),
    ses AS (SELECT s.id, s.team_id FROM public.sessions s JOIN public.teams t ON t.id = s.team_id AND t.is_stay
            WHERE s.status <> 'cancelled' AND s.session_date BETWEEN v_today - 56 AND v_today),
    att AS (SELECT count(*) AS possible,
                   count(a.id) FILTER (WHERE a.status IN ('present', 'late')) AS came
            FROM ses JOIN public.player_teams pt ON pt."teamId" = ses.team_id
            LEFT JOIN public.session_attendance a ON a.session_id = ses.id AND a.player_id = pt."playerId"),
    fl AS (SELECT sp.id,
                  (SELECT c FROM public.wemwbs_checks c WHERE c.player_id = sp.id ORDER BY c.taken_on, c.created_at LIMIT 1) AS f,
                  (SELECT c FROM public.wemwbs_checks c WHERE c.player_id = sp.id ORDER BY c.taken_on DESC, c.created_at DESC LIMIT 1) AS l
           FROM sp),
    long AS (SELECT * FROM fl WHERE (f).id IS NOT NULL AND (l).id <> (f).id AND (l).taken_on - (f).taken_on >= 90)
    SELECT jsonb_build_object(
      'players', (SELECT count(*) FROM sp),
      'teams', (SELECT count(*) FROM public.teams WHERE is_stay),
      'sessions_8w', (SELECT count(*) FROM ses),
      'attendance_8w', (SELECT CASE WHEN possible > 0 THEN round(100.0 * came / possible) END FROM att),
      'got_started', (SELECT count(*) FROM public.stay_get_started g WHERE g.player_id IN (SELECT id FROM sp)),
      'open_followups', (SELECT count(*) FROM public.player_alerts pa WHERE pa.status = 'open' AND pa.player_id IN (SELECT id FROM sp)),
      'with_check', (SELECT count(*) FROM fl WHERE (f).id IS NOT NULL),
      'three_months', (SELECT count(*) FROM long),
      'up_3_after_3m', (SELECT count(*) FROM long WHERE (l).total - (f).total >= 3),
      'roles', (SELECT count(*) FROM public.role_log r WHERE r.player_id IN (SELECT id FROM sp) AND r.started_on >= v_today - 365),
      'shoutouts', (SELECT count(*) FROM public.stay_shoutouts WHERE NOT hidden AND given_on >= v_today - 365)
    )
  );
END;
$$;
REVOKE ALL ON FUNCTION public.stay_impact() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stay_impact() TO authenticated;

CREATE OR REPLACE FUNCTION public.stay_impact_export()
RETURNS TABLE (code text, age_group text, got_started_month text, sessions_attended integer, roles integer,
               shoutouts integer, checks integer, first_score integer, latest_score integer, change integer,
               months_between integer)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_stay_lead() THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  WITH sp AS (SELECT DISTINCT pt."playerId" AS id FROM public.player_teams pt JOIN public.teams t ON t.id = pt."teamId" WHERE t.is_stay)
  SELECT upper(left(md5(sp.id::text || 'fp-stay-export'), 8)),
         public.stay_age_group(p.dob),
         to_char(g.started_on, 'YYYY-MM'),
         (SELECT count(*)::int FROM public.session_attendance a JOIN public.sessions s ON s.id = a.session_id
          JOIN public.teams t ON t.id = s.team_id AND t.is_stay
          WHERE a.player_id = sp.id AND a.status IN ('present', 'late')),
         (SELECT count(*)::int FROM public.role_log r WHERE r.player_id = sp.id),
         (SELECT count(*)::int FROM public.stay_shoutouts so WHERE so.player_id = sp.id AND NOT so.hidden),
         (SELECT count(*)::int FROM public.wemwbs_checks c WHERE c.player_id = sp.id),
         f.total, CASE WHEN l.id <> f.id THEN l.total END, CASE WHEN l.id <> f.id THEN l.total - f.total END,
         CASE WHEN l.id <> f.id THEN ((l.taken_on - f.taken_on) / 30)::int END
  FROM sp
  JOIN public.players p ON p.id = sp.id
  LEFT JOIN public.stay_get_started g ON g.player_id = sp.id
  LEFT JOIN LATERAL (SELECT c.id, c.total, c.taken_on FROM public.wemwbs_checks c WHERE c.player_id = sp.id
                     ORDER BY c.taken_on, c.created_at LIMIT 1) f ON true
  LEFT JOIN LATERAL (SELECT c.id, c.total, c.taken_on FROM public.wemwbs_checks c WHERE c.player_id = sp.id
                     ORDER BY c.taken_on DESC, c.created_at DESC LIMIT 1) l ON true
  ORDER BY 1;
END;
$$;
REVOKE ALL ON FUNCTION public.stay_impact_export() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stay_impact_export() TO authenticated;
