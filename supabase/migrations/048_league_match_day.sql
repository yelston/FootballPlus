-- 048: Champions Football League match-day tools (brief, Champions section):
--   * Part I and Part II fixtures for each division: home and away against the other teams,
--     on dates the coordinator picks, with pitch and kick-off time, and a referees' rota.
--   * Team sheet: the team manager ticks who is present before kick-off.
--   * Result by the referee or coordinator; the division table updates by itself.
--   * Character score: both coaches and the referee answer 3 questions, 1 to 5 (respect for the
--     referee and the other team; fair and safe play; encouraging, not shouting).
--   * Player of the Day: the other team's coach picks one player from the team sheet. If the player
--     is in FootballPlus they get superhero points (rule player_of_day).
--   * A league page anyone can open: fixtures, results, both tables, Player of the Day (first name
--     and team only).
--   * End-of-Part report: games played, attendance, character scores Part I to Part II, referees.
-- Outside clubs still have no app accounts: team managers use their private team link (033),
-- referees use one shared referee link per league. Admins can do everything in the app.
-- Additive: new columns on leagues and league_matches, two tables, new functions.
-- league_record_result keeps its signature; its body moves into an internal function.

-- 1. Settings and match fields ---------------------------------------------------------------
ALTER TABLE public.leagues
  ADD COLUMN IF NOT EXISTS part1_dates date[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS part2_dates date[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS referee_token uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS public_page boolean NOT NULL DEFAULT true;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'leagues_referee_token_key') THEN
    ALTER TABLE public.leagues ADD CONSTRAINT leagues_referee_token_key UNIQUE (referee_token);
  END IF;
END $$;

ALTER TABLE public.league_matches
  ADD COLUMN IF NOT EXISTS part integer CHECK (part IN (1, 2)),
  ADD COLUMN IF NOT EXISTS division integer CHECK (division IN (1, 2)),
  ADD COLUMN IF NOT EXISTS referee_name text CHECK (length(referee_name) <= 80),
  ADD COLUMN IF NOT EXISTS referee_player_id uuid REFERENCES public.players(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS home_potd_id uuid REFERENCES public.league_players(id) ON DELETE SET NULL,  -- picked by the away coach
  ADD COLUMN IF NOT EXISTS away_potd_id uuid REFERENCES public.league_players(id) ON DELETE SET NULL;  -- picked by the home coach

-- Finals days: a "final" game the coordinator adds by hand.
ALTER TABLE public.league_matches DROP CONSTRAINT IF EXISTS league_matches_stage_check;
ALTER TABLE public.league_matches ADD CONSTRAINT league_matches_stage_check
  CHECK (stage IN ('pool', 'placement', 'division', 'final'));

-- 2. Team sheets and character scores ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.league_sheets (
  match_id uuid NOT NULL REFERENCES public.league_matches(id) ON DELETE CASCADE,
  league_team_id uuid NOT NULL REFERENCES public.league_teams(id) ON DELETE CASCADE,
  league_player_id uuid NOT NULL REFERENCES public.league_players(id) ON DELETE CASCADE,
  ticked_by text NOT NULL CHECK (ticked_by IN ('manager', 'coordinator')),
  ticked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, league_player_id)
);
CREATE INDEX IF NOT EXISTS league_sheets_team ON public.league_sheets (league_team_id);

CREATE TABLE IF NOT EXISTS public.league_character (
  match_id uuid NOT NULL REFERENCES public.league_matches(id) ON DELETE CASCADE,
  rated_team_id uuid NOT NULL REFERENCES public.league_teams(id) ON DELETE CASCADE,
  scorer text NOT NULL CHECK (scorer IN ('home_coach', 'away_coach', 'referee')),
  respect smallint NOT NULL CHECK (respect BETWEEN 1 AND 5),
  fair_play smallint NOT NULL CHECK (fair_play BETWEEN 1 AND 5),
  encouraging smallint NOT NULL CHECK (encouraging BETWEEN 1 AND 5),
  entered_by uuid REFERENCES public.users(id) ON DELETE SET NULL,   -- set when an admin entered it
  entered_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, rated_team_id, scorer)
);

ALTER TABLE public.league_sheets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.league_character ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.league_sheets, public.league_character FROM anon, authenticated;
GRANT SELECT ON public.league_sheets, public.league_character TO authenticated;
DROP POLICY IF EXISTS "Admins read team sheets" ON public.league_sheets;
CREATE POLICY "Admins read team sheets" ON public.league_sheets FOR SELECT TO authenticated
  USING (public.has_staff_role(ARRAY['admin']));
DROP POLICY IF EXISTS "Admins read character scores" ON public.league_character;
CREATE POLICY "Admins read character scores" ON public.league_character FOR SELECT TO authenticated
  USING (public.has_staff_role(ARRAY['admin']));

-- 3. Link league players to FootballPlus players ------------------------------------------------
-- Same first name, same last initial, same year of birth, and only one such FP player.
CREATE OR REPLACE FUNCTION public.league_link_fp_players(p_league_id uuid)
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
  WITH cand AS (
    SELECT lp.id AS lp_id, min(p.id::text)::uuid AS player_id, count(*) AS n
    FROM public.league_players lp
    JOIN public.league_teams t ON t.id = lp.league_team_id
    JOIN public.players p ON lower(btrim(p."firstName")) = lower(btrim(lp.first_name))
                         AND upper(left(btrim(p."lastName"), 1)) = lp.last_initial
                         AND extract(year FROM p.dob)::integer = lp.birth_year
    WHERE t.league_id = p_league_id AND lp.player_id IS NULL
    GROUP BY lp.id
  )
  UPDATE public.league_players lp SET player_id = c.player_id
  FROM cand c WHERE c.lp_id = lp.id AND c.n = 1;
  GET DIAGNOSTICS v = ROW_COUNT;
  RETURN v;
END;
$$;
REVOKE ALL ON FUNCTION public.league_link_fp_players(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.league_link_fp_players(uuid) TO authenticated;

-- 4. Part dates and division fixtures -----------------------------------------------------------
CREATE OR REPLACE FUNCTION public.league_set_part_dates(p_league_id uuid, p_part integer, p_dates date[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_dates date[];
BEGIN
  IF NOT public.has_staff_role(ARRAY['admin']) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF p_part NOT IN (1, 2) THEN RAISE EXCEPTION 'part must be 1 or 2' USING ERRCODE = '22023'; END IF;
  SELECT COALESCE(array_agg(DISTINCT d ORDER BY d), '{}') INTO v_dates FROM unnest(p_dates) d WHERE d IS NOT NULL;
  IF array_length(v_dates, 1) > 20 THEN RAISE EXCEPTION 'up to 20 match days' USING ERRCODE = '22023'; END IF;
  IF p_part = 1 THEN UPDATE public.leagues SET part1_dates = v_dates WHERE id = p_league_id;
  ELSE UPDATE public.leagues SET part2_dates = v_dates WHERE id = p_league_id; END IF;
  RETURN COALESCE(array_length(v_dates, 1), 0);
END;
$$;
REVOKE ALL ON FUNCTION public.league_set_part_dates(uuid, integer, date[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.league_set_part_dates(uuid, integer, date[]) TO authenticated;

-- Each division plays home and away against every other team in it. With 4 teams that is 6
-- rounds; rounds are spread over the Part's match days in order (2 rounds a day with 3 days).
-- Games on one day are placed like the classification round: first free pitch, no team twice
-- at the same time.
CREATE OR REPLACE FUNCTION public.league_make_part(p_league_id uuid, p_part integer)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_l public.leagues%ROWTYPE;
  v_dates date[];
  v_n integer;
  dv record;
  v_ids uuid[];
  v_k integer;
  v_rounds integer;
  v_r integer;
  v_half integer;
  i integer;
  m record;
  v_slot integer;
  v_pitch integer;
  v_made integer := 0;
BEGIN
  IF NOT public.has_staff_role(ARRAY['admin']) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_l FROM public.leagues WHERE id = p_league_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'league not found' USING ERRCODE = '22023'; END IF;
  IF p_part NOT IN (1, 2) THEN RAISE EXCEPTION 'part must be 1 or 2' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM public.league_matches WHERE league_id = p_league_id AND stage = 'division' AND part = p_part) THEN
    RAISE EXCEPTION 'Part % fixtures already exist; clear them first', p_part USING ERRCODE = '22023';
  END IF;
  v_dates := CASE WHEN p_part = 1 THEN v_l.part1_dates ELSE v_l.part2_dates END;
  v_n := COALESCE(array_length(v_dates, 1), 0);
  IF v_n = 0 THEN RAISE EXCEPTION 'add the Part % match days first', p_part USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.league_teams WHERE league_id = p_league_id AND division IS NOT NULL AND status <> 'withdrawn') THEN
    RAISE EXCEPTION 'no divisions yet: finish the classification round first' USING ERRCODE = '22023';
  END IF;

  CREATE TEMP TABLE _want (ord serial, age_group text, division integer, round integer, rounds integer,
                           home uuid, away uuid) ON COMMIT DROP;
  FOR dv IN SELECT DISTINCT age_group, division FROM public.league_teams
            WHERE league_id = p_league_id AND division IS NOT NULL AND status <> 'withdrawn'
            ORDER BY age_group, division LOOP
    SELECT array_agg(id ORDER BY final_position NULLS LAST, team_name) INTO v_ids FROM public.league_teams
    WHERE league_id = p_league_id AND age_group = dv.age_group AND division = dv.division AND status <> 'withdrawn';
    v_k := array_length(v_ids, 1);
    IF v_k % 2 = 1 THEN v_ids := v_ids || NULL::uuid; v_k := v_k + 1; END IF;
    IF v_k < 2 THEN CONTINUE; END IF;
    v_half := v_k - 1;
    v_rounds := 2 * v_half;
    FOR v_r IN 1..v_rounds LOOP
      FOR i IN 0..(v_k / 2 - 1) LOOP
        DECLARE
          rr integer := ((v_r - 1) % v_half) + 1;
          a integer := CASE WHEN i = 0 THEN 1 ELSE ((rr - 1 + i) % (v_k - 1)) + 2 END;
          b integer := ((rr - 1 + (v_k - 1 - i)) % (v_k - 1)) + 2;
          h uuid;
          aw uuid;
        BEGIN
          IF a = b OR v_ids[a] IS NULL OR v_ids[b] IS NULL THEN CONTINUE; END IF;
          -- Alternate home and away; the second half swaps them so every pair plays both ways.
          IF (rr + i) % 2 = 0 THEN h := v_ids[a]; aw := v_ids[b]; ELSE h := v_ids[b]; aw := v_ids[a]; END IF;
          IF v_r > v_half THEN
            INSERT INTO _want (age_group, division, round, rounds, home, away) VALUES (dv.age_group, dv.division, v_r, v_rounds, aw, h);
          ELSE
            INSERT INTO _want (age_group, division, round, rounds, home, away) VALUES (dv.age_group, dv.division, v_r, v_rounds, h, aw);
          END IF;
        END;
      END LOOP;
    END LOOP;
  END LOOP;

  CREATE TEMP TABLE _busy (day integer, slot integer, pitch integer, team uuid) ON COMMIT DROP;
  FOR m IN SELECT w.*, LEAST(v_n, ((w.round - 1) * v_n) / w.rounds + 1) AS day FROM _want w ORDER BY 8, w.round, w.ord LOOP
    -- Games of a later round on the same day start after this team's earlier games.
    SELECT COALESCE(max(slot) + 1, 0) INTO v_slot FROM _busy WHERE day = m.day AND team IN (m.home, m.away);
    LOOP
      SELECT min(px) INTO v_pitch FROM generate_series(1, v_l.pitches) px
      WHERE NOT EXISTS (SELECT 1 FROM _busy b WHERE b.day = m.day AND b.slot = v_slot AND b.pitch = px);
      EXIT WHEN v_pitch IS NOT NULL;
      v_slot := v_slot + 1;
    END LOOP;
    INSERT INTO _busy VALUES (m.day, v_slot, v_pitch, m.home), (m.day, v_slot, v_pitch, m.away);
    INSERT INTO public.league_matches
      (league_id, age_group, stage, part, division, round, home_team_id, away_team_id, match_date, kickoff, pitch)
    VALUES
      (p_league_id, m.age_group, 'division', p_part, m.division, m.round, m.home, m.away, v_dates[m.day],
       v_l.day_start + make_interval(mins => v_slot * (v_l.game_minutes + v_l.gap_minutes)), v_pitch);
    v_made := v_made + 1;
  END LOOP;
  RETURN v_made;
END;
$$;
REVOKE ALL ON FUNCTION public.league_make_part(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.league_make_part(uuid, integer) TO authenticated;

-- Clear a Part's fixtures, only while nothing has been played or entered.
CREATE OR REPLACE FUNCTION public.league_clear_part(p_league_id uuid, p_part integer)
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
  IF EXISTS (SELECT 1 FROM public.league_matches m WHERE m.league_id = p_league_id AND m.stage = 'division' AND m.part = p_part
             AND (m.status = 'played' OR EXISTS (SELECT 1 FROM public.league_sheets s WHERE s.match_id = m.id)
                  OR EXISTS (SELECT 1 FROM public.league_character c WHERE c.match_id = m.id))) THEN
    RAISE EXCEPTION 'games in this Part already have results or team sheets; change single games instead' USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.league_matches WHERE league_id = p_league_id AND stage = 'division' AND part = p_part;
  GET DIAGNOSTICS v = ROW_COUNT;
  RETURN v;
END;
$$;
REVOKE ALL ON FUNCTION public.league_clear_part(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.league_clear_part(uuid, integer) TO authenticated;

-- Move a game, or set its referee (the rota). Referee can be a FootballPlus player (young referee).
CREATE OR REPLACE FUNCTION public.league_update_match(p_match_id uuid, p_date date, p_kickoff time, p_pitch integer,
                                                      p_referee_name text, p_referee_player_id uuid DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_staff_role(ARRAY['admin']) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF p_pitch IS NOT NULL AND (p_pitch < 1 OR p_pitch > 12) THEN
    RAISE EXCEPTION 'pitch must be 1 to 12' USING ERRCODE = '22023';
  END IF;
  UPDATE public.league_matches
  SET match_date = COALESCE(p_date, match_date), kickoff = COALESCE(p_kickoff, kickoff), pitch = COALESCE(p_pitch, pitch),
      referee_name = NULLIF(left(btrim(COALESCE(p_referee_name, '')), 80), ''),
      referee_player_id = p_referee_player_id
  WHERE id = p_match_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'match not found' USING ERRCODE = '22023'; END IF;
  -- A FootballPlus referee's name shows as first name + last initial if none was typed.
  UPDATE public.league_matches m
  SET referee_name = p."firstName" || ' ' || left(p."lastName", 1)
  FROM public.players p
  WHERE m.id = p_match_id AND p.id = m.referee_player_id AND m.referee_name IS NULL;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.league_update_match(uuid, date, time, integer, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.league_update_match(uuid, date, time, integer, text, uuid) TO authenticated;

-- Finals days: the coordinator adds a single game (any two teams of an age group).
CREATE OR REPLACE FUNCTION public.league_add_final(p_league_id uuid, p_home uuid, p_away uuid, p_date date,
                                                   p_kickoff time, p_pitch integer, p_label text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_h public.league_teams%ROWTYPE;
  v_a public.league_teams%ROWTYPE;
  v_id uuid;
BEGIN
  IF NOT public.has_staff_role(ARRAY['admin']) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_h FROM public.league_teams WHERE id = p_home AND league_id = p_league_id;
  SELECT * INTO v_a FROM public.league_teams WHERE id = p_away AND league_id = p_league_id;
  IF v_h.id IS NULL OR v_a.id IS NULL OR v_h.id = v_a.id OR v_h.age_group <> v_a.age_group THEN
    RAISE EXCEPTION 'pick two different teams from one age group' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.league_matches (league_id, age_group, stage, home_team_id, away_team_id, home_label,
                                     match_date, kickoff, pitch)
  VALUES (p_league_id, v_h.age_group, 'final', p_home, p_away, NULLIF(left(btrim(COALESCE(p_label, '')), 60), ''),
          p_date, p_kickoff, COALESCE(p_pitch, 1))
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.league_add_final(uuid, uuid, uuid, date, time, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.league_add_final(uuid, uuid, uuid, date, time, integer, text) TO authenticated;

-- 5. Results: one internal function, used by admins and the referee link ----------------------

-- league_pool_table (034) only answers admins, so a referee's result would see no rows; this copy
-- doesn't check the caller and isn't callable from the app.
CREATE OR REPLACE FUNCTION public.league_pool_table_internal(p_league_id uuid)
RETURNS TABLE (age_group text, pool text, team_id uuid, pos integer)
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
           count(*) FILTER (WHERE r.gf > r.ga) AS won, count(*) FILTER (WHERE r.gf = r.ga) AS drawn,
           COALESCE(sum(r.gf), 0) AS gf, COALESCE(sum(r.ga), 0) AS ga
    FROM public.league_teams t LEFT JOIN res r ON r.team = t.id
    WHERE t.league_id = p_league_id AND t.pool IS NOT NULL
    GROUP BY t.age_group, t.pool, t.id, t.team_name
  )
  SELECT age_group, pool, id,
         row_number() OVER (PARTITION BY age_group, pool
                            ORDER BY 3 * won + drawn DESC, gf - ga DESC, gf DESC, team_name)::integer
  FROM agg
$$;
REVOKE ALL ON FUNCTION public.league_pool_table_internal(uuid) FROM PUBLIC, anon, authenticated;

-- Saves a result. Pool round done -> placement games get their teams; placement result -> final
-- positions and divisions. Not callable from the app: admins and the referee link call it.
CREATE OR REPLACE FUNCTION public.league_apply_result(p_match_id uuid, p_home integer, p_away integer,
                                                      p_winner_team_id uuid, p_by uuid)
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
  SELECT * INTO v_m FROM public.league_matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'match not found' USING ERRCODE = '22023'; END IF;
  IF v_m.home_team_id IS NULL OR v_m.away_team_id IS NULL THEN
    RAISE EXCEPTION 'teams for this game aren''t known yet' USING ERRCODE = '22023';
  END IF;
  IF p_home IS NULL OR p_away IS NULL OR p_home < 0 OR p_away < 0 OR p_home > 99 OR p_away > 99 THEN
    RAISE EXCEPTION 'enter both scores' USING ERRCODE = '22023';
  END IF;

  IF v_m.stage IN ('placement', 'final') THEN
    IF p_home > p_away THEN v_winner := v_m.home_team_id;
    ELSIF p_away > p_home THEN v_winner := v_m.away_team_id;
    ELSIF p_winner_team_id IN (v_m.home_team_id, v_m.away_team_id) THEN v_winner := p_winner_team_id;
    ELSE RAISE EXCEPTION 'this game needs a winner: pick who won on penalties' USING ERRCODE = '22023';
    END IF;
    v_loser := CASE WHEN v_winner = v_m.home_team_id THEN v_m.away_team_id ELSE v_m.home_team_id END;
  END IF;

  UPDATE public.league_matches
  SET home_score = p_home, away_score = p_away, winner_team_id = v_winner, status = 'played',
      result_by = p_by, result_at = now()
  WHERE id = p_match_id;

  IF v_m.stage = 'pool' THEN
    IF NOT EXISTS (SELECT 1 FROM public.league_matches
                   WHERE league_id = v_m.league_id AND age_group = v_m.age_group AND stage = 'pool' AND status <> 'played') THEN
      UPDATE public.league_matches pm
      SET home_team_id = (SELECT team_id FROM public.league_pool_table_internal(v_m.league_id) t
                          WHERE t.age_group = pm.age_group AND t.pool = 'A' AND t.pos = (pm.placement_for + 1) / 2),
          away_team_id = (SELECT team_id FROM public.league_pool_table_internal(v_m.league_id) t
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
REVOKE ALL ON FUNCTION public.league_apply_result(uuid, integer, integer, uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Same signature as 034, same behaviour for admins.
CREATE OR REPLACE FUNCTION public.league_record_result(p_match_id uuid, p_home integer, p_away integer,
                                                       p_winner_team_id uuid DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_staff_role(ARRAY['admin']) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN public.league_apply_result(p_match_id, p_home, p_away, p_winner_team_id, auth.uid());
END;
$$;
REVOKE ALL ON FUNCTION public.league_record_result(uuid, integer, integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.league_record_result(uuid, integer, integer, uuid) TO authenticated;

-- 6. Who may act on a game ------------------------------------------------------------------------
-- Returns the caller's role for this match: 'admin', 'referee', 'home', 'away', or NULL.
-- Links work from the day before to 3 days after the game (Singapore).
CREATE OR REPLACE FUNCTION public.league_actor(p_match_id uuid, p_token uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_m public.league_matches%ROWTYPE;
  v_today date := (now() AT TIME ZONE 'Asia/Singapore')::date;
BEGIN
  SELECT * INTO v_m FROM public.league_matches WHERE id = p_match_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF p_token IS NULL THEN
    RETURN CASE WHEN public.has_staff_role(ARRAY['admin']) THEN 'admin' END;
  END IF;
  IF v_today NOT BETWEEN v_m.match_date - 1 AND v_m.match_date + 3 THEN RETURN NULL; END IF;
  IF EXISTS (SELECT 1 FROM public.leagues WHERE id = v_m.league_id AND referee_token = p_token) THEN RETURN 'referee'; END IF;
  IF EXISTS (SELECT 1 FROM public.league_teams WHERE id = v_m.home_team_id AND edit_token = p_token AND status <> 'withdrawn') THEN RETURN 'home'; END IF;
  IF EXISTS (SELECT 1 FROM public.league_teams WHERE id = v_m.away_team_id AND edit_token = p_token AND status <> 'withdrawn') THEN RETURN 'away'; END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.league_actor(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Referee link: enter a result.
CREATE OR REPLACE FUNCTION public.league_ref_result(p_token uuid, p_match_id uuid, p_home integer, p_away integer,
                                                    p_winner_team_id uuid DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_token IS NULL OR public.league_actor(p_match_id, p_token) IS DISTINCT FROM 'referee' THEN
    RAISE EXCEPTION 'this link can''t change that game' USING ERRCODE = '42501';
  END IF;
  RETURN public.league_apply_result(p_match_id, p_home, p_away, p_winner_team_id, NULL);
END;
$$;
REVOKE ALL ON FUNCTION public.league_ref_result(uuid, uuid, integer, integer, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.league_ref_result(uuid, uuid, integer, integer, uuid) TO anon, authenticated;

-- 7. Team sheet ------------------------------------------------------------------------------------
-- The manager (team link) or an admin ticks who is present. Replaces the team's sheet for this game.
CREATE OR REPLACE FUNCTION public.league_save_sheet(p_match_id uuid, p_team_id uuid, p_players uuid[],
                                                    p_token uuid DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor text := COALESCE(public.league_actor(p_match_id, p_token), 'none');
  v_m public.league_matches%ROWTYPE;
  v integer;
BEGIN
  SELECT * INTO v_m FROM public.league_matches WHERE id = p_match_id;
  IF p_team_id IS NULL OR p_team_id NOT IN (v_m.home_team_id, v_m.away_team_id) THEN
    RAISE EXCEPTION 'that team isn''t in this game' USING ERRCODE = '22023';
  END IF;
  IF NOT (v_actor = 'admin'
          OR (v_actor = 'home' AND p_team_id = v_m.home_team_id)
          OR (v_actor = 'away' AND p_team_id = v_m.away_team_id)) THEN
    RAISE EXCEPTION 'only the team manager or the coordinator can change this team sheet' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(COALESCE(p_players, '{}')) x
             WHERE NOT EXISTS (SELECT 1 FROM public.league_players lp WHERE lp.id = x AND lp.league_team_id = p_team_id)) THEN
    RAISE EXCEPTION 'pick players from this team''s squad' USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.league_sheets WHERE match_id = p_match_id AND league_team_id = p_team_id
    AND league_player_id <> ALL (COALESCE(p_players, '{}'));
  INSERT INTO public.league_sheets (match_id, league_team_id, league_player_id, ticked_by)
  SELECT p_match_id, p_team_id, x, CASE WHEN v_actor = 'admin' THEN 'coordinator' ELSE 'manager' END
  FROM unnest(COALESCE(p_players, '{}')) x
  ON CONFLICT (match_id, league_player_id) DO NOTHING;
  SELECT count(*) INTO v FROM public.league_sheets WHERE match_id = p_match_id AND league_team_id = p_team_id;
  RETURN v;
END;
$$;
REVOKE ALL ON FUNCTION public.league_save_sheet(uuid, uuid, uuid[], uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.league_save_sheet(uuid, uuid, uuid[], uuid) TO anon, authenticated;

-- 8. Character score -------------------------------------------------------------------------------
-- Home coach scores the away team, away coach the home team, the referee both. Admins can enter
-- any of them (from paper). Saving again replaces the earlier answers.
CREATE OR REPLACE FUNCTION public.league_save_character(p_match_id uuid, p_rated_team_id uuid, p_scorer text,
                                                        p_respect integer, p_fair_play integer, p_encouraging integer,
                                                        p_token uuid DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor text := COALESCE(public.league_actor(p_match_id, p_token), 'none');
  v_m public.league_matches%ROWTYPE;
  v_scorer text := p_scorer;
BEGIN
  SELECT * INTO v_m FROM public.league_matches WHERE id = p_match_id;
  IF p_rated_team_id IS NULL OR p_rated_team_id NOT IN (v_m.home_team_id, v_m.away_team_id) THEN
    RAISE EXCEPTION 'that team isn''t in this game' USING ERRCODE = '22023';
  END IF;
  IF v_actor = 'home' THEN v_scorer := 'home_coach';
  ELSIF v_actor = 'away' THEN v_scorer := 'away_coach';
  ELSIF v_actor = 'referee' THEN v_scorer := 'referee';
  ELSIF v_actor IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF v_scorer NOT IN ('home_coach', 'away_coach', 'referee') THEN
    RAISE EXCEPTION 'say who gave this score' USING ERRCODE = '22023';
  END IF;
  IF (v_scorer = 'home_coach' AND p_rated_team_id <> v_m.away_team_id)
     OR (v_scorer = 'away_coach' AND p_rated_team_id <> v_m.home_team_id) THEN
    RAISE EXCEPTION 'coaches score the other team' USING ERRCODE = '22023';
  END IF;
  IF v_m.status <> 'played' AND v_actor <> 'admin' AND v_m.match_date > (now() AT TIME ZONE 'Asia/Singapore')::date THEN
    RAISE EXCEPTION 'character scores open on match day' USING ERRCODE = '22023';
  END IF;
  IF p_respect NOT BETWEEN 1 AND 5 OR p_fair_play NOT BETWEEN 1 AND 5 OR p_encouraging NOT BETWEEN 1 AND 5 THEN
    RAISE EXCEPTION 'answer all 3 questions, 1 to 5' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.league_character (match_id, rated_team_id, scorer, respect, fair_play, encouraging, entered_by)
  VALUES (p_match_id, p_rated_team_id, v_scorer, p_respect, p_fair_play, p_encouraging,
          CASE WHEN v_actor = 'admin' THEN auth.uid() END)
  ON CONFLICT (match_id, rated_team_id, scorer) DO UPDATE
  SET respect = EXCLUDED.respect, fair_play = EXCLUDED.fair_play, encouraging = EXCLUDED.encouraging,
      entered_by = EXCLUDED.entered_by, entered_at = now();
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.league_save_character(uuid, uuid, text, integer, integer, integer, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.league_save_character(uuid, uuid, text, integer, integer, integer, uuid) TO anon, authenticated;

-- 9. Player of the Day -----------------------------------------------------------------------------
-- The other team's coach (or an admin) picks one player of a team, from its team sheet if it has
-- one. A FootballPlus player gets the player_of_day points (when the rule is on); changing the pick
-- moves the points. NULL clears the pick.
CREATE OR REPLACE FUNCTION public.league_pick_potd(p_match_id uuid, p_team_id uuid, p_league_player_id uuid,
                                                   p_token uuid DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor text := COALESCE(public.league_actor(p_match_id, p_token), 'none');
  v_m public.league_matches%ROWTYPE;
  v_old uuid;
  v_fp uuid;
  v_rule public.point_rules%ROWTYPE;
  v_ref text := 'cfl:' || p_match_id::text || ':' || p_team_id::text;
BEGIN
  SELECT * INTO v_m FROM public.league_matches WHERE id = p_match_id FOR UPDATE;
  IF p_team_id IS NULL OR p_team_id NOT IN (v_m.home_team_id, v_m.away_team_id) THEN
    RAISE EXCEPTION 'that team isn''t in this game' USING ERRCODE = '22023';
  END IF;
  IF NOT (v_actor = 'admin'
          OR (v_actor = 'away' AND p_team_id = v_m.home_team_id)
          OR (v_actor = 'home' AND p_team_id = v_m.away_team_id)) THEN
    RAISE EXCEPTION 'Player of the Day is picked by the other team''s coach' USING ERRCODE = '42501';
  END IF;
  IF p_league_player_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.league_players WHERE id = p_league_player_id AND league_team_id = p_team_id) THEN
      RAISE EXCEPTION 'pick a player from that team' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (SELECT 1 FROM public.league_sheets WHERE match_id = p_match_id AND league_team_id = p_team_id)
       AND NOT EXISTS (SELECT 1 FROM public.league_sheets WHERE match_id = p_match_id AND league_player_id = p_league_player_id) THEN
      RAISE EXCEPTION 'pick a player on today''s team sheet' USING ERRCODE = '22023';
    END IF;
  END IF;

  v_old := CASE WHEN p_team_id = v_m.home_team_id THEN v_m.home_potd_id ELSE v_m.away_potd_id END;
  IF p_team_id = v_m.home_team_id THEN
    UPDATE public.league_matches SET home_potd_id = p_league_player_id WHERE id = p_match_id;
  ELSE
    UPDATE public.league_matches SET away_potd_id = p_league_player_id WHERE id = p_match_id;
  END IF;

  -- Points follow the pick.
  IF v_old IS DISTINCT FROM p_league_player_id THEN
    DELETE FROM public.point_awards WHERE rule_key = 'player_of_day' AND source_ref = v_ref;
    SELECT player_id INTO v_fp FROM public.league_players WHERE id = p_league_player_id;
    SELECT * INTO v_rule FROM public.point_rules WHERE key = 'player_of_day';
    IF v_fp IS NOT NULL AND v_rule.active THEN
      INSERT INTO public.point_awards (player_id, rule_key, points, note, source_ref, awarded_by, awarded_on)
      VALUES (v_fp, 'player_of_day', v_rule.points, 'Champions Football League', v_ref,
              CASE WHEN v_actor = 'admin' THEN auth.uid() END, v_m.match_date)
      ON CONFLICT (player_id, rule_key, source_ref) DO NOTHING;
    END IF;
  END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.league_pick_potd(uuid, uuid, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.league_pick_potd(uuid, uuid, uuid, uuid) TO anon, authenticated;

-- 10. What a link sees -----------------------------------------------------------------------------
-- One game as the given actor sees it: both squads with sheet ticks, scores, picks.
CREATE OR REPLACE FUNCTION public.league_game_json(p_match_id uuid, p_actor text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'id', m.id, 'age_group', m.age_group, 'stage', m.stage, 'part', m.part, 'division', m.division,
    'match_date', m.match_date, 'kickoff', to_char(m.kickoff, 'HH24:MI'), 'pitch', m.pitch,
    'status', m.status, 'home_score', m.home_score, 'away_score', m.away_score, 'winner_team_id', m.winner_team_id,
    'referee_name', m.referee_name, 'label', m.home_label,
    'me', p_actor,
    'home', jsonb_build_object('id', h.id, 'name', h.team_name, 'club', h.club, 'potd', m.home_potd_id),
    'away', jsonb_build_object('id', a.id, 'name', a.team_name, 'club', a.club, 'potd', m.away_potd_id),
    'squads', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', lp.id, 'team_id', lp.league_team_id, 'name', lp.first_name || ' ' || lp.last_initial,
        'present', EXISTS (SELECT 1 FROM public.league_sheets s WHERE s.match_id = m.id AND s.league_player_id = lp.id),
        'fp', lp.player_id IS NOT NULL) ORDER BY lp.first_name, lp.last_initial)
      FROM public.league_players lp WHERE lp.league_team_id IN (m.home_team_id, m.away_team_id)), '[]'::jsonb),
    'character', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('rated_team_id', c.rated_team_id, 'scorer', c.scorer,
                                          'respect', c.respect, 'fair_play', c.fair_play, 'encouraging', c.encouraging))
      FROM public.league_character c WHERE c.match_id = m.id), '[]'::jsonb)
  )
  FROM public.league_matches m
  LEFT JOIN public.league_teams h ON h.id = m.home_team_id
  LEFT JOIN public.league_teams a ON a.id = m.away_team_id
  WHERE m.id = p_match_id
$$;
REVOKE ALL ON FUNCTION public.league_game_json(uuid, text) FROM PUBLIC, anon, authenticated;

-- Team manager link: this team's games from yesterday to the next 14 days (games 3 days back can
-- still be finished off).
CREATE OR REPLACE FUNCTION public.league_team_games(p_token uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_t public.league_teams%ROWTYPE;
  v_today date := (now() AT TIME ZONE 'Asia/Singapore')::date;
BEGIN
  SELECT * INTO v_t FROM public.league_teams WHERE edit_token = p_token AND status <> 'withdrawn';
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'team_id', v_t.id, 'team_name', v_t.team_name,
    'games', COALESCE((
      SELECT jsonb_agg(public.league_game_json(m.id, CASE WHEN m.home_team_id = v_t.id THEN 'home' ELSE 'away' END)
                       ORDER BY m.match_date, m.kickoff)
      FROM public.league_matches m
      WHERE v_t.id IN (m.home_team_id, m.away_team_id) AND m.status <> 'cancelled'
        AND m.match_date BETWEEN v_today - 3 AND v_today + 14), '[]'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.league_team_games(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.league_team_games(uuid) TO anon, authenticated;

-- Referee link: every game of one day (default today) in that league.
CREATE OR REPLACE FUNCTION public.league_ref_games(p_token uuid, p_date date DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_l public.leagues%ROWTYPE;
  v_today date := (now() AT TIME ZONE 'Asia/Singapore')::date;
  v_day date := COALESCE(p_date, v_today);
BEGIN
  SELECT * INTO v_l FROM public.leagues WHERE referee_token = p_token;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF v_day NOT BETWEEN v_today - 3 AND v_today + 1 THEN v_day := v_today; END IF;
  RETURN jsonb_build_object(
    'league_name', v_l.name, 'day', v_day,
    'days', COALESCE((SELECT jsonb_agg(DISTINCT match_date) FROM public.league_matches
                      WHERE league_id = v_l.id AND match_date BETWEEN v_today - 3 AND v_today + 1), '[]'::jsonb),
    'games', COALESCE((
      SELECT jsonb_agg(public.league_game_json(m.id, 'referee') ORDER BY m.kickoff, m.pitch)
      FROM public.league_matches m
      WHERE m.league_id = v_l.id AND m.match_date = v_day AND m.status <> 'cancelled'
        AND m.home_team_id IS NOT NULL AND m.away_team_id IS NOT NULL), '[]'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.league_ref_games(uuid, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.league_ref_games(uuid, date) TO anon, authenticated;

-- Admin: any day's games with everything (the match-day screen).
CREATE OR REPLACE FUNCTION public.league_admin_games(p_league_id uuid, p_date date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_staff_role(ARRAY['admin']) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(public.league_game_json(m.id, 'admin') ORDER BY m.kickoff, m.pitch)
    FROM public.league_matches m
    WHERE m.league_id = p_league_id AND m.match_date = p_date
      AND m.home_team_id IS NOT NULL AND m.away_team_id IS NOT NULL), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.league_admin_games(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.league_admin_games(uuid, date) TO authenticated;

-- 11. Tables -----------------------------------------------------------------------------------------
-- Division table for a Part: 3 points a win, 1 a draw; then goal difference, goals scored, name.
CREATE OR REPLACE FUNCTION public.league_division_rows(p_league_id uuid)
RETURNS TABLE (part integer, age_group text, division integer, team_id uuid, team_name text, played integer,
               won integer, drawn integer, lost integer, goals_for integer, goals_against integer, points integer,
               pos integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH parts AS (
    SELECT DISTINCT m.part, t.id AS team_id, t.age_group, t.division, t.team_name
    FROM public.league_matches m
    JOIN public.league_teams t ON t.id IN (m.home_team_id, m.away_team_id)
    WHERE m.league_id = p_league_id AND m.stage = 'division'
  ), res AS (
    SELECT m.part, m.home_team_id AS team, m.home_score AS gf, m.away_score AS ga FROM public.league_matches m
    WHERE m.league_id = p_league_id AND m.stage = 'division' AND m.status = 'played'
    UNION ALL
    SELECT m.part, m.away_team_id, m.away_score, m.home_score FROM public.league_matches m
    WHERE m.league_id = p_league_id AND m.stage = 'division' AND m.status = 'played'
  ), agg AS (
    SELECT p.part, p.age_group, p.division, p.team_id, p.team_name,
           count(r.team)::integer AS played,
           count(*) FILTER (WHERE r.gf > r.ga)::integer AS won,
           count(*) FILTER (WHERE r.gf = r.ga)::integer AS drawn,
           count(*) FILTER (WHERE r.gf < r.ga)::integer AS lost,
           COALESCE(sum(r.gf), 0)::integer AS gf, COALESCE(sum(r.ga), 0)::integer AS ga
    FROM parts p LEFT JOIN res r ON r.team = p.team_id AND r.part = p.part
    GROUP BY p.part, p.age_group, p.division, p.team_id, p.team_name
  )
  SELECT part, age_group, division, team_id, team_name, played, won, drawn, lost, gf, ga, 3 * won + drawn,
         row_number() OVER (PARTITION BY part, age_group, division
                            ORDER BY 3 * won + drawn DESC, gf - ga DESC, gf DESC, team_name)::integer
  FROM agg
  ORDER BY part, age_group, division, 13
$$;
REVOKE ALL ON FUNCTION public.league_division_rows(uuid) FROM PUBLIC, anon, authenticated;

-- Character table: each team's average of every answer it was given (1 to 5), per Part.
CREATE OR REPLACE FUNCTION public.league_character_rows(p_league_id uuid)
RETURNS TABLE (part integer, age_group text, team_id uuid, team_name text, scores integer,
               respect numeric, fair_play numeric, encouraging numeric, overall numeric, pos integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH agg AS (
    SELECT COALESCE(m.part, 0) AS part, t.age_group, t.id, t.team_name, count(*)::integer AS n,
           round(avg(c.respect), 2) AS r, round(avg(c.fair_play), 2) AS f, round(avg(c.encouraging), 2) AS e,
           round(avg((c.respect + c.fair_play + c.encouraging) / 3.0), 2) AS o
    FROM public.league_character c
    JOIN public.league_matches m ON m.id = c.match_id
    JOIN public.league_teams t ON t.id = c.rated_team_id
    WHERE m.league_id = p_league_id
    GROUP BY 1, t.age_group, t.id, t.team_name
  )
  SELECT part, age_group, id, team_name, n, r, f, e, o,
         rank() OVER (PARTITION BY part, age_group ORDER BY o DESC)::integer
  FROM agg
  ORDER BY part, age_group, 10, team_name
$$;
REVOKE ALL ON FUNCTION public.league_character_rows(uuid) FROM PUBLIC, anon, authenticated;

-- Admin: both tables.
CREATE OR REPLACE FUNCTION public.league_tables(p_league_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_staff_role(ARRAY['admin']) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'divisions', COALESCE((SELECT jsonb_agg(to_jsonb(d)) FROM public.league_division_rows(p_league_id) d), '[]'::jsonb),
    'character', COALESCE((SELECT jsonb_agg(to_jsonb(c)) FROM public.league_character_rows(p_league_id) c), '[]'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.league_tables(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.league_tables(uuid) TO authenticated;

-- 12. Public league page -----------------------------------------------------------------------------
-- Anyone with the link: fixtures, results, both tables, Player of the Day (first name and team only).
-- No squads, no contacts, no referees' names (they may be young players).
CREATE OR REPLACE FUNCTION public.league_public(p_league_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'name', l.name, 'age_groups', l.age_groups,
    'games', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', m.id, 'age_group', m.age_group, 'stage', m.stage, 'part', m.part, 'division', m.division,
        'pool', m.pool, 'label', m.home_label,
        'match_date', m.match_date, 'kickoff', to_char(m.kickoff, 'HH24:MI'), 'pitch', m.pitch, 'status', m.status,
        'home', COALESCE(h.team_name, m.home_label), 'away', COALESCE(a.team_name, m.away_label),
        'home_score', m.home_score, 'away_score', m.away_score,
        'winner', CASE WHEN m.winner_team_id = m.home_team_id THEN 'home' WHEN m.winner_team_id = m.away_team_id THEN 'away' END,
        'home_potd', hp.first_name, 'away_potd', ap.first_name)
        ORDER BY m.match_date, m.kickoff, m.pitch)
      FROM public.league_matches m
      LEFT JOIN public.league_teams h ON h.id = m.home_team_id
      LEFT JOIN public.league_teams a ON a.id = m.away_team_id
      LEFT JOIN public.league_players hp ON hp.id = m.home_potd_id
      LEFT JOIN public.league_players ap ON ap.id = m.away_potd_id
      WHERE m.league_id = l.id AND m.status <> 'cancelled'), '[]'::jsonb),
    'divisions', COALESCE((SELECT jsonb_agg(to_jsonb(d) - 'team_id') FROM public.league_division_rows(l.id) d), '[]'::jsonb),
    'pools', COALESCE((SELECT jsonb_agg(jsonb_build_object('age_group', p.age_group, 'pool', p.pool, 'pos', p.pos,
                                                            'team_name', t.team_name))
                       FROM public.league_pool_table_internal(l.id) p JOIN public.league_teams t ON t.id = p.team_id), '[]'::jsonb),
    'character', COALESCE((SELECT jsonb_agg(to_jsonb(c) - 'team_id') FROM public.league_character_rows(l.id) c), '[]'::jsonb))
  FROM public.leagues l
  WHERE l.id = p_league_id AND l.public_page
$$;
REVOKE ALL ON FUNCTION public.league_public(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.league_public(uuid) TO anon, authenticated;

-- 13. End-of-Part report (admins) -----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.league_part_report(p_league_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_staff_role(ARRAY['admin']) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'parts', COALESCE((
      SELECT jsonb_agg(x ORDER BY x->>'part') FROM (
        SELECT jsonb_build_object(
          'part', m.part,
          'games', count(*),
          'played', count(*) FILTER (WHERE m.status = 'played'),
          'goals', COALESCE(sum(m.home_score + m.away_score) FILTER (WHERE m.status = 'played'), 0),
          'sheets', count(*) FILTER (WHERE EXISTS (SELECT 1 FROM public.league_sheets s WHERE s.match_id = m.id)),
          'players_present', (SELECT count(*) FROM public.league_sheets s JOIN public.league_matches mm ON mm.id = s.match_id
                              WHERE mm.league_id = p_league_id AND mm.stage = 'division' AND mm.part = m.part),
          'different_players', (SELECT count(DISTINCT s.league_player_id) FROM public.league_sheets s JOIN public.league_matches mm ON mm.id = s.match_id
                                WHERE mm.league_id = p_league_id AND mm.stage = 'division' AND mm.part = m.part),
          'fp_players', (SELECT count(DISTINCT lp.player_id) FROM public.league_sheets s
                         JOIN public.league_matches mm ON mm.id = s.match_id
                         JOIN public.league_players lp ON lp.id = s.league_player_id
                         WHERE mm.league_id = p_league_id AND mm.stage = 'division' AND mm.part = m.part),
          'character_avg', (SELECT round(avg((c.respect + c.fair_play + c.encouraging) / 3.0), 2)
                            FROM public.league_character c JOIN public.league_matches mm ON mm.id = c.match_id
                            WHERE mm.league_id = p_league_id AND mm.stage = 'division' AND mm.part = m.part),
          'potd_fp', count(*) FILTER (WHERE EXISTS (SELECT 1 FROM public.league_players lp
                                                    WHERE lp.id IN (m.home_potd_id, m.away_potd_id) AND lp.player_id IS NOT NULL))
        ) AS x
        FROM public.league_matches m
        WHERE m.league_id = p_league_id AND m.stage = 'division'
        GROUP BY m.part) q), '[]'::jsonb),
    'character', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('team_name', t.team_name, 'age_group', t.age_group,
                                          'part1', c1.overall, 'part2', c2.overall) ORDER BY t.age_group, t.team_name)
      FROM public.league_teams t
      LEFT JOIN public.league_character_rows(p_league_id) c1 ON c1.team_id = t.id AND c1.part = 1
      LEFT JOIN public.league_character_rows(p_league_id) c2 ON c2.team_id = t.id AND c2.part = 2
      WHERE t.league_id = p_league_id AND (c1.team_id IS NOT NULL OR c2.team_id IS NOT NULL)), '[]'::jsonb),
    'referees', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('name', r.referee_name, 'fp', r.fp, 'games', r.n) ORDER BY r.n DESC, r.referee_name)
      FROM (SELECT m.referee_name, bool_or(m.referee_player_id IS NOT NULL) AS fp, count(*) AS n
            FROM public.league_matches m
            WHERE m.league_id = p_league_id AND m.status = 'played' AND m.referee_name IS NOT NULL
            GROUP BY m.referee_name) r), '[]'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.league_part_report(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.league_part_report(uuid) TO authenticated;
