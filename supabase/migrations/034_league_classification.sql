-- 034: Champions Football League classification round (brief: "23 Jan 2027: 2 pools of 4
-- per age group, 3 games each, then positions 1 to 8; top 4 to Division 1, bottom 4 to
-- Division 2").
-- The coordinator draws pools, the app makes the fixtures (pitch and kick-off), results go
-- in on the day, pool tables update by themselves, and once a pool round is done the
-- placement games (1st v 1st, 2nd v 2nd ...) fill in. Placement results set each team's
-- final position and division. Admins only for now; referees come with Part I.
-- Additive: new columns on leagues and league_teams, one table, five functions.

-- 1. Settings and team fields ------------------------------------------------------------
ALTER TABLE public.leagues
  ADD COLUMN IF NOT EXISTS classification_date date DEFAULT '2027-01-23',
  ADD COLUMN IF NOT EXISTS day_start time DEFAULT '14:00',
  ADD COLUMN IF NOT EXISTS pitches integer DEFAULT 4 CHECK (pitches BETWEEN 1 AND 12),
  ADD COLUMN IF NOT EXISTS game_minutes integer DEFAULT 15 CHECK (game_minutes BETWEEN 5 AND 90),
  ADD COLUMN IF NOT EXISTS gap_minutes integer DEFAULT 5 CHECK (gap_minutes BETWEEN 0 AND 60);

ALTER TABLE public.league_teams
  ADD COLUMN IF NOT EXISTS pool text CHECK (pool IN ('A', 'B')),
  ADD COLUMN IF NOT EXISTS pool_seed integer,
  ADD COLUMN IF NOT EXISTS final_position integer CHECK (final_position BETWEEN 1 AND 32),
  ADD COLUMN IF NOT EXISTS division integer CHECK (division IN (1, 2));

-- 2. Matches -------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.league_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  league_id uuid NOT NULL REFERENCES public.leagues(id) ON DELETE CASCADE,
  age_group text NOT NULL,
  stage text NOT NULL CHECK (stage IN ('pool', 'placement', 'division')),
  pool text CHECK (pool IN ('A', 'B')),
  round integer,                      -- pool round 1-3
  placement_for integer,              -- placement game for positions n and n+1 (1, 3, 5, 7)
  home_team_id uuid REFERENCES public.league_teams(id) ON DELETE SET NULL,
  away_team_id uuid REFERENCES public.league_teams(id) ON DELETE SET NULL,
  home_label text,                    -- e.g. "1st Pool A" until known
  away_label text,
  match_date date NOT NULL,
  kickoff time NOT NULL,
  pitch integer NOT NULL,
  home_score integer CHECK (home_score BETWEEN 0 AND 99),
  away_score integer CHECK (away_score BETWEEN 0 AND 99),
  winner_team_id uuid REFERENCES public.league_teams(id) ON DELETE SET NULL,  -- placement draws: on penalties
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'played', 'cancelled')),
  result_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  result_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS league_matches_day ON public.league_matches (league_id, match_date, kickoff, pitch);

ALTER TABLE public.league_matches ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.league_matches FROM anon, authenticated;
GRANT SELECT ON public.league_matches TO authenticated;
DROP POLICY IF EXISTS "Admins read league matches" ON public.league_matches;
CREATE POLICY "Admins read league matches" ON public.league_matches FOR SELECT TO authenticated
  USING (public.has_staff_role(ARRAY['admin']));

CREATE OR REPLACE FUNCTION public.league_ordinal(n integer)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT n || CASE WHEN n % 100 IN (11, 12, 13) THEN 'th'
                   WHEN n % 10 = 1 THEN 'st' WHEN n % 10 = 2 THEN 'nd' WHEN n % 10 = 3 THEN 'rd' ELSE 'th' END
$$;

-- 3. Draw pools (approved teams only) ---------------------------------------------------------
CREATE OR REPLACE FUNCTION public.league_draw_pools(p_league_id uuid, p_age_group text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_n integer;
BEGIN
  IF NOT public.has_staff_role(ARRAY['admin']) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM public.league_matches WHERE league_id = p_league_id AND age_group = p_age_group) THEN
    RAISE EXCEPTION 'fixtures already made for %; clear them first', p_age_group USING ERRCODE = '22023';
  END IF;
  SELECT count(*) INTO v_n FROM public.league_teams
  WHERE league_id = p_league_id AND age_group = p_age_group AND status = 'approved';
  IF v_n < 4 OR v_n % 2 = 1 THEN
    RAISE EXCEPTION 'need an even number of confirmed teams (4 to 16) in %, have %', p_age_group, v_n USING ERRCODE = '22023';
  END IF;

  UPDATE public.league_teams SET pool = NULL, pool_seed = NULL
  WHERE league_id = p_league_id AND age_group = p_age_group;

  WITH shuffled AS (
    SELECT id, row_number() OVER (ORDER BY random()) AS rn
    FROM public.league_teams
    WHERE league_id = p_league_id AND age_group = p_age_group AND status = 'approved'
  )
  UPDATE public.league_teams t
  SET pool = CASE WHEN s.rn % 2 = 1 THEN 'A' ELSE 'B' END,
      pool_seed = (s.rn + 1) / 2,
      updated_at = now()
  FROM shuffled s WHERE s.id = t.id;
  RETURN v_n;
END;
$$;
REVOKE ALL ON FUNCTION public.league_draw_pools(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.league_draw_pools(uuid, text) TO authenticated;

-- 4. Make the classification-day fixtures ------------------------------------------------------
-- Every age group with pools drawn gets a round robin in each pool, then placement games.
-- Games go into the earliest kick-off where a pitch is free and neither team is already
-- playing; placement games come after that age group's last pool game.
CREATE OR REPLACE FUNCTION public.league_make_classification(p_league_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_l public.leagues%ROWTYPE;
  v_groups text[];
  g text;
  p text;
  v_ids uuid[];
  v_k integer;
  v_r integer;
  i integer;
  v_slot integer;
  v_pitch integer;
  v_after integer;
  v_made integer := 0;
  m record;
BEGIN
  IF NOT public.has_staff_role(ARRAY['admin']) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_l FROM public.leagues WHERE id = p_league_id;
  IF EXISTS (SELECT 1 FROM public.league_matches WHERE league_id = p_league_id AND stage IN ('pool', 'placement')) THEN
    RAISE EXCEPTION 'classification fixtures already exist; clear them first' USING ERRCODE = '22023';
  END IF;
  SELECT array_agg(DISTINCT age_group ORDER BY age_group) INTO v_groups
  FROM public.league_teams WHERE league_id = p_league_id AND pool IS NOT NULL;
  IF v_groups IS NULL THEN
    RAISE EXCEPTION 'draw the pools first' USING ERRCODE = '22023';
  END IF;

  -- Wanted games, in play order: round by round across age groups and pools.
  CREATE TEMP TABLE _want (ord serial, age_group text, stage text, pool text, round integer, placement_for integer,
                           home uuid, away uuid, home_label text, away_label text) ON COMMIT DROP;
  FOR v_r IN 1..15 LOOP
    FOREACH g IN ARRAY v_groups LOOP
      FOREACH p IN ARRAY ARRAY['A', 'B'] LOOP
        SELECT array_agg(id ORDER BY pool_seed) INTO v_ids FROM public.league_teams
        WHERE league_id = p_league_id AND age_group = g AND pool = p;
        v_k := COALESCE(array_length(v_ids, 1), 0);
        IF v_k % 2 = 1 THEN  -- odd pool: add a "bye" so the circle method works
          v_ids := v_ids || NULL::uuid;
          v_k := v_k + 1;
        END IF;
        IF v_k < 2 OR v_r > v_k - 1 THEN CONTINUE; END IF;
        -- Circle method: fix team 1, rotate the rest.
        FOR i IN 0..(v_k / 2 - 1) LOOP
          DECLARE
            a integer := CASE WHEN i = 0 THEN 1 ELSE ((v_r - 1 + i) % (v_k - 1)) + 2 END;
            b integer := ((v_r - 1 + (v_k - 1 - i)) % (v_k - 1)) + 2;
          BEGIN
            IF a <> b AND v_ids[a] IS NOT NULL AND v_ids[b] IS NOT NULL THEN
              INSERT INTO _want (age_group, stage, pool, round, home, away)
              VALUES (g, 'pool', p, v_r, v_ids[a], v_ids[b]);
            END IF;
          END;
        END LOOP;
      END LOOP;
    END LOOP;
  END LOOP;
  -- Placement: 1st v 1st (positions 1-2), 2nd v 2nd (3-4) ...
  FOREACH g IN ARRAY v_groups LOOP
    SELECT count(*) INTO v_k FROM public.league_teams WHERE league_id = p_league_id AND age_group = g AND pool = 'A';
    FOR i IN 1..v_k LOOP
      INSERT INTO _want (age_group, stage, placement_for, home_label, away_label)
      VALUES (g, 'placement', 2 * i - 1, public.league_ordinal(i) || ' Pool A', public.league_ordinal(i) || ' Pool B');
    END LOOP;
  END LOOP;

  -- Place each game.
  CREATE TEMP TABLE _busy (slot integer, pitch integer, team uuid) ON COMMIT DROP;
  FOR m IN SELECT * FROM _want ORDER BY ord LOOP
    v_after := 0;
    IF m.stage = 'placement' THEN
      SELECT COALESCE(max(b.slot) + 1, 0) INTO v_after FROM _busy b
      JOIN _want w ON w.home = b.team OR w.away = b.team
      WHERE w.age_group = m.age_group AND w.stage = 'pool';
    END IF;
    v_slot := v_after;
    LOOP
      SELECT min(px) INTO v_pitch FROM generate_series(1, v_l.pitches) px
      WHERE NOT EXISTS (SELECT 1 FROM _busy b WHERE b.slot = v_slot AND b.pitch = px);
      EXIT WHEN v_pitch IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM _busy b WHERE b.slot = v_slot AND b.team IN (m.home, m.away));
      v_slot := v_slot + 1;
    END LOOP;
    INSERT INTO _busy VALUES (v_slot, v_pitch, m.home), (v_slot, v_pitch, m.away);
    INSERT INTO public.league_matches
      (league_id, age_group, stage, pool, round, placement_for, home_team_id, away_team_id, home_label, away_label,
       match_date, kickoff, pitch)
    VALUES
      (p_league_id, m.age_group, m.stage, m.pool, m.round, m.placement_for, m.home, m.away, m.home_label, m.away_label,
       v_l.classification_date,
       v_l.day_start + make_interval(mins => v_slot * (v_l.game_minutes + v_l.gap_minutes)),
       v_pitch);
    v_made := v_made + 1;
  END LOOP;
  RETURN v_made;
END;
$$;
REVOKE ALL ON FUNCTION public.league_make_classification(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.league_make_classification(uuid) TO authenticated;


-- Clear classification fixtures (e.g. to redo the draw). Keeps teams; resets positions.
CREATE OR REPLACE FUNCTION public.league_clear_classification(p_league_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v integer;
BEGIN
  IF NOT public.has_staff_role(ARRAY['admin']) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.league_matches WHERE league_id = p_league_id AND stage IN ('pool', 'placement');
  GET DIAGNOSTICS v = ROW_COUNT;
  UPDATE public.league_teams SET final_position = NULL, division = NULL WHERE league_id = p_league_id;
  RETURN v;
END;
$$;
REVOKE ALL ON FUNCTION public.league_clear_classification(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.league_clear_classification(uuid) TO authenticated;

-- 5. Pool tables: 3 points a win, 1 a draw; then goal difference, goals scored, name ------------
CREATE OR REPLACE FUNCTION public.league_pool_table(p_league_id uuid)
RETURNS TABLE (age_group text, pool text, team_id uuid, team_name text, played integer, won integer, drawn integer,
               lost integer, goals_for integer, goals_against integer, points integer, pos integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH res AS (
    SELECT m.home_team_id AS team, m.home_score AS gf, m.away_score AS ga FROM public.league_matches m
    WHERE m.league_id = p_league_id AND m.stage = 'pool' AND m.status = 'played'
    UNION ALL
    SELECT m.away_team_id, m.away_score, m.home_score FROM public.league_matches m
    WHERE m.league_id = p_league_id AND m.stage = 'pool' AND m.status = 'played'
  ), agg AS (
    SELECT t.age_group, t.pool, t.id, t.team_name,
           count(r.team)::integer AS played,
           count(*) FILTER (WHERE r.gf > r.ga)::integer AS won,
           count(*) FILTER (WHERE r.gf = r.ga)::integer AS drawn,
           count(*) FILTER (WHERE r.gf < r.ga)::integer AS lost,
           COALESCE(sum(r.gf), 0)::integer AS gf, COALESCE(sum(r.ga), 0)::integer AS ga
    FROM public.league_teams t LEFT JOIN res r ON r.team = t.id
    WHERE t.league_id = p_league_id AND t.pool IS NOT NULL
      AND (public.has_staff_role(ARRAY['admin']))
    GROUP BY t.age_group, t.pool, t.id, t.team_name
  )
  SELECT age_group, pool, id, team_name, played, won, drawn, lost, gf, ga, 3 * won + drawn,
         row_number() OVER (PARTITION BY age_group, pool
                            ORDER BY 3 * won + drawn DESC, gf - ga DESC, gf DESC, team_name)::integer
  FROM agg
  ORDER BY age_group, pool, 12
$$;
REVOKE ALL ON FUNCTION public.league_pool_table(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.league_pool_table(uuid) TO authenticated;

-- 6. Enter a result -------------------------------------------------------------------------------
-- Pool round finished for an age group -> placement games get their teams. A placement result
-- sets both teams' final positions; the top half go to Division 1.
CREATE OR REPLACE FUNCTION public.league_record_result(p_match_id uuid, p_home integer, p_away integer,
                                                       p_winner_team_id uuid DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_m public.league_matches%ROWTYPE;
  v_winner uuid;
  v_loser uuid;
  v_size integer;
BEGIN
  IF NOT public.has_staff_role(ARRAY['admin']) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_m FROM public.league_matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'match not found' USING ERRCODE = '22023'; END IF;
  IF v_m.home_team_id IS NULL OR v_m.away_team_id IS NULL THEN
    RAISE EXCEPTION 'teams for this game aren''t known yet' USING ERRCODE = '22023';
  END IF;
  IF p_home IS NULL OR p_away IS NULL OR p_home < 0 OR p_away < 0 THEN
    RAISE EXCEPTION 'enter both scores' USING ERRCODE = '22023';
  END IF;

  IF v_m.stage = 'placement' THEN
    IF p_home > p_away THEN v_winner := v_m.home_team_id;
    ELSIF p_away > p_home THEN v_winner := v_m.away_team_id;
    ELSIF p_winner_team_id IN (v_m.home_team_id, v_m.away_team_id) THEN v_winner := p_winner_team_id;
    ELSE RAISE EXCEPTION 'a placement game needs a winner: pick who won on penalties' USING ERRCODE = '22023';
    END IF;
    v_loser := CASE WHEN v_winner = v_m.home_team_id THEN v_m.away_team_id ELSE v_m.home_team_id END;
  END IF;

  UPDATE public.league_matches
  SET home_score = p_home, away_score = p_away, winner_team_id = v_winner, status = 'played',
      result_by = auth.uid(), result_at = now()
  WHERE id = p_match_id;

  IF v_m.stage = 'pool' THEN
    -- All pool games for this age group played: fill in placement games from the tables.
    IF NOT EXISTS (SELECT 1 FROM public.league_matches
                   WHERE league_id = v_m.league_id AND age_group = v_m.age_group AND stage = 'pool' AND status <> 'played') THEN
      UPDATE public.league_matches pm
      SET home_team_id = (SELECT team_id FROM public.league_pool_table(v_m.league_id) t
                          WHERE t.age_group = pm.age_group AND t.pool = 'A' AND t.pos = (pm.placement_for + 1) / 2),
          away_team_id = (SELECT team_id FROM public.league_pool_table(v_m.league_id) t
                          WHERE t.age_group = pm.age_group AND t.pool = 'B' AND t.pos = (pm.placement_for + 1) / 2)
      WHERE pm.league_id = v_m.league_id AND pm.age_group = v_m.age_group AND pm.stage = 'placement'
        AND pm.status = 'scheduled';
      RETURN 'placement games ready';
    END IF;
    RETURN 'saved';
  END IF;

  IF v_m.stage = 'placement' THEN
    SELECT count(*) INTO v_size FROM public.league_teams
    WHERE league_id = v_m.league_id AND age_group = v_m.age_group AND pool IS NOT NULL;
    UPDATE public.league_teams
    SET final_position = CASE WHEN id = v_winner THEN v_m.placement_for ELSE v_m.placement_for + 1 END,
        division = CASE WHEN (CASE WHEN id = v_winner THEN v_m.placement_for ELSE v_m.placement_for + 1 END) <= v_size / 2
                        THEN 1 ELSE 2 END,
        updated_at = now()
    WHERE id IN (v_winner, v_loser);
  END IF;
  RETURN 'saved';
END;
$$;
REVOKE ALL ON FUNCTION public.league_record_result(uuid, integer, integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.league_record_result(uuid, integer, integer, uuid) TO authenticated;
