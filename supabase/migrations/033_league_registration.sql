-- 033: Champions Football League, team registration (brief: "Before 8 Jan 2027: team
-- registration: club, age group, team manager's contact, squad list (first name, last
-- initial, year of birth), parent consent confirmed by the club").
-- Outside clubs don't get app accounts (brief). The coordinator shares one sign-up link
-- (with a code); a team manager fills it in without logging in and gets a private link to
-- edit their squad until registration closes. Only admins see the teams and contacts.
-- The app stores only what the brief lists: no surnames, no full dates of birth.
-- Additive: three tables, five functions. Fixtures come in a later migration.

-- 1. Tables ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.leagues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  programme_id uuid REFERENCES public.programmes(id) ON DELETE SET NULL,
  age_groups text[] NOT NULL DEFAULT ARRAY['U8', 'U10', 'U12'],
  teams_per_group integer NOT NULL DEFAULT 8 CHECK (teams_per_group BETWEEN 2 AND 32),
  registration_code text NOT NULL UNIQUE CHECK (registration_code ~ '^[A-Z0-9]{6,12}$'),
  registration_closes_on date,                -- last day managers can register or edit
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.league_teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  league_id uuid NOT NULL REFERENCES public.leagues(id) ON DELETE CASCADE,
  age_group text NOT NULL,
  club text NOT NULL CHECK (length(club) BETWEEN 1 AND 120),
  team_name text NOT NULL CHECK (length(team_name) BETWEEN 1 AND 120),
  manager_name text NOT NULL CHECK (length(manager_name) BETWEEN 1 AND 120),
  manager_phone text NOT NULL CHECK (length(manager_phone) BETWEEN 6 AND 40),
  manager_email text CHECK (manager_email IS NULL OR length(manager_email) <= 200),
  consent_confirmed boolean NOT NULL DEFAULT false,
  consent_confirmed_at timestamptz,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'withdrawn')),
  fp_team_id uuid REFERENCES public.teams(id) ON DELETE SET NULL,   -- when it's one of FP's own teams
  edit_token uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,         -- the manager's private link
  coordinator_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS league_teams_league ON public.league_teams (league_id, age_group);

CREATE TABLE IF NOT EXISTS public.league_players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  league_team_id uuid NOT NULL REFERENCES public.league_teams(id) ON DELETE CASCADE,
  first_name text NOT NULL CHECK (length(first_name) BETWEEN 1 AND 60),
  last_initial text NOT NULL CHECK (last_initial ~ '^[A-Z]$'),
  birth_year integer NOT NULL CHECK (birth_year BETWEEN 2000 AND 2030),
  player_id uuid REFERENCES public.players(id) ON DELETE SET NULL,   -- FP player, when known
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS league_players_team ON public.league_players (league_team_id);

-- 2. Access: admins (the coordinator) only; managers go through the functions below --------
ALTER TABLE public.leagues ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.league_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.league_players ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.leagues, public.league_teams, public.league_players FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.leagues, public.league_teams, public.league_players TO authenticated;

DROP POLICY IF EXISTS "Admins manage leagues" ON public.leagues;
CREATE POLICY "Admins manage leagues" ON public.leagues FOR ALL TO authenticated
  USING (public.has_staff_role(ARRAY['admin'])) WITH CHECK (public.has_staff_role(ARRAY['admin']));
DROP POLICY IF EXISTS "Admins manage league teams" ON public.league_teams;
CREATE POLICY "Admins manage league teams" ON public.league_teams FOR ALL TO authenticated
  USING (public.has_staff_role(ARRAY['admin'])) WITH CHECK (public.has_staff_role(ARRAY['admin']));
DROP POLICY IF EXISTS "Admins manage league players" ON public.league_players;
CREATE POLICY "Admins manage league players" ON public.league_players FOR ALL TO authenticated
  USING (public.has_staff_role(ARRAY['admin'])) WITH CHECK (public.has_staff_role(ARRAY['admin']));

-- 3. Helpers --------------------------------------------------------------------------------
-- Is registration open for this league today (Singapore)?
CREATE OR REPLACE FUNCTION public.league_registration_open(p_league public.leagues)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT p_league.registration_closes_on IS NULL
      OR (now() AT TIME ZONE 'Asia/Singapore')::date <= p_league.registration_closes_on
$$;

-- Replace a team's squad from JSON: [{"first_name":"Aiden","last_initial":"T","birth_year":2016}, ...]
CREATE OR REPLACE FUNCTION public.league_set_squad(p_team_id uuid, p_players jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer;
BEGIN
  IF jsonb_typeof(COALESCE(p_players, '[]'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION 'squad must be a list' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(COALESCE(p_players, '[]'::jsonb)) > 25 THEN
    RAISE EXCEPTION 'at most 25 players' USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.league_players WHERE league_team_id = p_team_id;
  INSERT INTO public.league_players (league_team_id, first_name, last_initial, birth_year)
  SELECT p_team_id,
         trim(x->>'first_name'),
         upper(left(trim(x->>'last_initial'), 1)),
         (x->>'birth_year')::integer
  FROM jsonb_array_elements(COALESCE(p_players, '[]'::jsonb)) x
  WHERE trim(COALESCE(x->>'first_name', '')) <> '';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.league_set_squad(uuid, jsonb) FROM PUBLIC, anon, authenticated;

-- 4. Public functions for team managers (no login) -------------------------------------------
-- What the sign-up page shows for a code. Nothing about other teams beyond counts.
CREATE OR REPLACE FUNCTION public.league_signup_info(p_code text)
RETURNS TABLE (league_name text, age_groups text[], teams_per_group integer, closes_on date,
               is_open boolean, group_counts jsonb)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT l.name, l.age_groups, l.teams_per_group, l.registration_closes_on,
         public.league_registration_open(l),
         COALESCE((SELECT jsonb_object_agg(g, (SELECT count(*) FROM public.league_teams t
                                               WHERE t.league_id = l.id AND t.age_group = g AND t.status <> 'withdrawn'))
                   FROM unnest(l.age_groups) g), '{}'::jsonb)
  FROM public.leagues l
  WHERE l.registration_code = upper(trim(p_code))
$$;
REVOKE ALL ON FUNCTION public.league_signup_info(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.league_signup_info(text) TO anon, authenticated;

-- Register a team. Returns the manager's private edit token.
CREATE OR REPLACE FUNCTION public.league_register_team(
  p_code text, p_age_group text, p_club text, p_team_name text,
  p_manager_name text, p_manager_phone text, p_manager_email text,
  p_consent boolean, p_players jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_league public.leagues%ROWTYPE;
  v_team uuid;
  v_token uuid;
BEGIN
  SELECT * INTO v_league FROM public.leagues WHERE registration_code = upper(trim(p_code));
  IF NOT FOUND THEN
    RAISE EXCEPTION 'that sign-up link isn''t valid' USING ERRCODE = '22023';
  END IF;
  IF NOT public.league_registration_open(v_league) THEN
    RAISE EXCEPTION 'registration has closed' USING ERRCODE = '22023';
  END IF;
  IF NOT (p_age_group = ANY (v_league.age_groups)) THEN
    RAISE EXCEPTION 'pick an age group' USING ERRCODE = '22023';
  END IF;
  IF NOT COALESCE(p_consent, false) THEN
    RAISE EXCEPTION 'the club must confirm parent consent' USING ERRCODE = '22023';
  END IF;
  -- Spam guard: a public form, so cap how many teams one league can take in a day.
  IF (SELECT count(*) FROM public.league_teams
      WHERE league_id = v_league.id AND created_at > now() - interval '1 day') >= 60 THEN
    RAISE EXCEPTION 'too many sign-ups today, please contact the coordinator' USING ERRCODE = '54000';
  END IF;

  INSERT INTO public.league_teams
    (league_id, age_group, club, team_name, manager_name, manager_phone, manager_email,
     consent_confirmed, consent_confirmed_at)
  VALUES
    (v_league.id, p_age_group, trim(p_club), trim(p_team_name), trim(p_manager_name),
     trim(p_manager_phone), nullif(trim(COALESCE(p_manager_email, '')), ''), true, now())
  RETURNING id, edit_token INTO v_team, v_token;

  PERFORM public.league_set_squad(v_team, p_players);
  RETURN v_token;
END;
$$;
REVOKE ALL ON FUNCTION public.league_register_team(text, text, text, text, text, text, text, boolean, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.league_register_team(text, text, text, text, text, text, text, boolean, jsonb) TO anon, authenticated;

-- The manager's own team, by private token.
CREATE OR REPLACE FUNCTION public.league_my_team(p_token uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'league_name', l.name, 'closes_on', l.registration_closes_on, 'is_open', public.league_registration_open(l),
    'age_group', t.age_group, 'club', t.club, 'team_name', t.team_name,
    'manager_name', t.manager_name, 'manager_phone', t.manager_phone, 'manager_email', t.manager_email,
    'status', t.status,
    'players', COALESCE((SELECT jsonb_agg(jsonb_build_object('first_name', p.first_name, 'last_initial', p.last_initial,
                                                            'birth_year', p.birth_year) ORDER BY p.first_name)
                         FROM public.league_players p WHERE p.league_team_id = t.id), '[]'::jsonb))
  FROM public.league_teams t JOIN public.leagues l ON l.id = t.league_id
  WHERE t.edit_token = p_token
$$;
REVOKE ALL ON FUNCTION public.league_my_team(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.league_my_team(uuid) TO anon, authenticated;

-- The manager updates contact details and squad until registration closes.
CREATE OR REPLACE FUNCTION public.league_update_my_team(
  p_token uuid, p_team_name text, p_manager_name text, p_manager_phone text, p_manager_email text, p_players jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_team public.league_teams%ROWTYPE;
  v_league public.leagues%ROWTYPE;
BEGIN
  SELECT * INTO v_team FROM public.league_teams WHERE edit_token = p_token FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'that link isn''t valid' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_league FROM public.leagues WHERE id = v_team.league_id;
  IF NOT public.league_registration_open(v_league) THEN
    RAISE EXCEPTION 'registration has closed; contact the coordinator for changes' USING ERRCODE = '22023';
  END IF;
  IF v_team.status = 'withdrawn' THEN
    RAISE EXCEPTION 'this team was withdrawn; contact the coordinator' USING ERRCODE = '22023';
  END IF;
  UPDATE public.league_teams
  SET team_name = trim(p_team_name), manager_name = trim(p_manager_name), manager_phone = trim(p_manager_phone),
      manager_email = nullif(trim(COALESCE(p_manager_email, '')), ''), updated_at = now()
  WHERE id = v_team.id;
  RETURN public.league_set_squad(v_team.id, p_players);
END;
$$;
REVOKE ALL ON FUNCTION public.league_update_my_team(uuid, text, text, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.league_update_my_team(uuid, text, text, text, text, jsonb) TO anon, authenticated;

-- 5. The 2027 league, ready to share (code can be changed by an admin) -------------------------
INSERT INTO public.leagues (name, programme_id, registration_code, registration_closes_on)
SELECT 'Champions Football League 2027',
       (SELECT id FROM public.programmes WHERE name = 'Champions Football League' LIMIT 1),
       upper(substr(md5(gen_random_uuid()::text), 1, 8)),
       '2027-01-08'
WHERE NOT EXISTS (SELECT 1 FROM public.leagues WHERE name = 'Champions Football League 2027');
