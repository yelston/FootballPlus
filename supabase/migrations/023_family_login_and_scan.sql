-- Phase 1, step 3: family login, team codes and QR scanning.
--
-- * teams.join_code: a short code coaches share; families use it to sign up.
-- * family_accounts: one row per family login (a Supabase auth user that is not staff).
-- * family_links: "this login is the parent of this child on this team". Starts
--   pending; a coach or admin confirms it (linking an existing player or adding
--   a new one) before any child data shows.
-- * join_team(), review_family_link(), new_join_code(), my_players().
-- * check_in(): verifies the shared rotating code (022) with pgcrypto, finds the
--   player's session today, creates one if the coach hasn't (Elston, 16 Dec),
--   and records the check-in. The 021 mirror copies it to the old attendance table.
--
-- Families never get read access to players, sessions or attendance tables:
-- everything goes through these checked functions. Additive and idempotent.

-- 1. Team join codes -------------------------------------------------------------------

ALTER TABLE public.teams ADD COLUMN IF NOT EXISTS join_code text;

CREATE OR REPLACE FUNCTION public.generate_join_code()
RETURNS text
LANGUAGE plpgsql
VOLATILE
SET search_path = public
AS $$
DECLARE
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
BEGIN
  LOOP
    v_code := '';
    FOR i IN 1..6 LOOP
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * 32)::int, 1);
    END LOOP;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.teams WHERE upper(join_code) = v_code);
  END LOOP;
  RETURN v_code;
END;
$$;

DO $$
DECLARE r record;
BEGIN
  -- One at a time so each new code is checked against the ones just given out.
  FOR r IN SELECT id FROM public.teams WHERE join_code IS NULL LOOP
    UPDATE public.teams SET join_code = public.generate_join_code() WHERE id = r.id;
  END LOOP;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS teams_join_code_key ON public.teams (upper(join_code));

-- Coaches and admins can give a team a fresh code (e.g. if it was posted publicly).
CREATE OR REPLACE FUNCTION public.new_join_code(p_team_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code text;
BEGIN
  IF NOT public.is_team_staff(p_team_id) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  v_code := public.generate_join_code();
  UPDATE public.teams SET join_code = v_code WHERE id = p_team_id;
  RETURN v_code;
END;
$$;

-- 2. Family accounts and child links --------------------------------------------------

CREATE TABLE IF NOT EXISTS public.family_accounts (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text,
  parent_pin_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.family_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_user_id uuid NOT NULL REFERENCES public.family_accounts(user_id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  child_first_name text NOT NULL CHECK (length(trim(child_first_name)) BETWEEN 1 AND 80),
  child_last_name text NOT NULL CHECK (length(trim(child_last_name)) BETWEEN 1 AND 80),
  child_dob date NOT NULL,
  relationship text NOT NULL DEFAULT 'parent' CHECK (relationship IN ('parent', 'guardian', 'self')),
  consent_version text NOT NULL,
  consent_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'rejected')),
  player_id uuid REFERENCES public.players(id) ON DELETE SET NULL,
  reviewed_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS family_links_unique_child
  ON public.family_links (family_user_id, team_id, lower(trim(child_first_name)), lower(trim(child_last_name)), child_dob);
CREATE INDEX IF NOT EXISTS family_links_team_status_idx ON public.family_links (team_id, status);
CREATE INDEX IF NOT EXISTS family_links_player_idx ON public.family_links (player_id);

ALTER TABLE public.family_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.family_accounts, public.family_links FROM anon, authenticated;
GRANT SELECT ON public.family_accounts, public.family_links TO authenticated;
-- The PIN hash never leaves the database.
REVOKE SELECT ON public.family_accounts FROM authenticated;
GRANT SELECT (user_id, display_name, created_at, updated_at) ON public.family_accounts TO authenticated;

DROP POLICY IF EXISTS "Family reads own account" ON public.family_accounts;
CREATE POLICY "Family reads own account" ON public.family_accounts
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_staff());

DROP POLICY IF EXISTS "Family reads own links" ON public.family_links;
CREATE POLICY "Family reads own links" ON public.family_links
  FOR SELECT TO authenticated USING (family_user_id = auth.uid() OR public.is_team_staff(team_id));

-- 3. Joining with a team code ---------------------------------------------------------

CREATE OR REPLACE FUNCTION public.join_team(
  p_code text,
  p_first_name text,
  p_last_name text,
  p_dob date,
  p_relationship text,
  p_consent_version text,
  p_display_name text DEFAULT NULL
)
RETURNS TABLE (link_id uuid, team_name text, status text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
  v_team record;
  v_link uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'sign in first' USING ERRCODE = '42501';
  END IF;
  IF p_consent_version IS NULL OR length(p_consent_version) = 0 THEN
    RAISE EXCEPTION 'consent needed' USING ERRCODE = '22023';
  END IF;
  IF p_dob IS NULL OR p_dob > current_date OR p_dob < current_date - interval '30 years' THEN
    RAISE EXCEPTION 'check the date of birth' USING ERRCODE = '22023';
  END IF;

  SELECT t.id, t.name INTO v_team FROM public.teams t
  WHERE upper(t.join_code) = upper(trim(p_code));
  IF NOT FOUND THEN
    RAISE EXCEPTION 'team code not found' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.family_accounts (user_id, display_name)
  VALUES (v_uid, nullif(trim(p_display_name), ''))
  ON CONFLICT (user_id) DO UPDATE
    SET display_name = coalesce(public.family_accounts.display_name, excluded.display_name);

  IF (SELECT count(*) FROM public.family_links WHERE family_user_id = v_uid) >= 10 THEN
    RAISE EXCEPTION 'too many children on this login' USING ERRCODE = '54000';
  END IF;

  INSERT INTO public.family_links
    (family_user_id, team_id, child_first_name, child_last_name, child_dob, relationship, consent_version, consent_at)
  VALUES
    (v_uid, v_team.id, trim(p_first_name), trim(p_last_name), p_dob, coalesce(p_relationship, 'parent'), p_consent_version, now())
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_link;

  IF v_link IS NULL THEN
    SELECT fl.id INTO v_link FROM public.family_links fl
    WHERE fl.family_user_id = v_uid AND fl.team_id = v_team.id
      AND lower(trim(fl.child_first_name)) = lower(trim(p_first_name))
      AND lower(trim(fl.child_last_name)) = lower(trim(p_last_name))
      AND fl.child_dob = p_dob;
  END IF;

  RETURN QUERY SELECT fl.id, v_team.name, fl.status FROM public.family_links fl WHERE fl.id = v_link;
END;
$$;

-- 4. Coach confirms or rejects a child link --------------------------------------------
-- p_player_id: link to this existing player. NULL with 'confirm' adds a new player
-- from the details the family gave, and puts them on the team.

CREATE OR REPLACE FUNCTION public.review_family_link(p_link_id uuid, p_action text, p_player_id uuid DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_link public.family_links%ROWTYPE;
  v_player uuid := p_player_id;
  v_reviewer uuid := (SELECT id FROM public.users WHERE id = auth.uid());
BEGIN
  SELECT * INTO v_link FROM public.family_links WHERE id = p_link_id FOR UPDATE;
  IF NOT FOUND OR NOT public.is_team_staff(v_link.team_id) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;

  IF p_action = 'reject' THEN
    UPDATE public.family_links
    SET status = 'rejected', player_id = NULL, reviewed_by = v_reviewer, reviewed_at = now()
    WHERE id = p_link_id;
    RETURN NULL;
  ELSIF p_action <> 'confirm' THEN
    RAISE EXCEPTION 'unknown action' USING ERRCODE = '22023';
  END IF;

  IF v_player IS NULL THEN
    INSERT INTO public.players ("firstName", "lastName", dob)
    VALUES (v_link.child_first_name, v_link.child_last_name, v_link.child_dob)
    RETURNING id INTO v_player;
  ELSIF NOT EXISTS (SELECT 1 FROM public.players WHERE id = v_player) THEN
    RAISE EXCEPTION 'player not found' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.player_teams ("playerId", "teamId") VALUES (v_player, v_link.team_id)
  ON CONFLICT DO NOTHING;

  UPDATE public.family_links
  SET status = 'confirmed', player_id = v_player, reviewed_by = v_reviewer, reviewed_at = now()
  WHERE id = p_link_id;
  RETURN v_player;
END;
$$;

-- 5. What a family can see about its own children --------------------------------------

CREATE OR REPLACE FUNCTION public.my_players()
RETURNS TABLE (player_id uuid, first_name text, last_name text, preferred_name text, team_names text[])
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id, p."firstName", p."lastName", p."preferredName",
         array(SELECT t.name FROM public.player_teams pt JOIN public.teams t ON t.id = pt."teamId"
               WHERE pt."playerId" = p.id ORDER BY t.name)
  FROM public.players p
  WHERE p.id IN (SELECT fl.player_id FROM public.family_links fl
                 WHERE fl.family_user_id = auth.uid() AND fl.status = 'confirmed')
  ORDER BY coalesce(p."preferredName", p."firstName");
$$;

-- The family's own sign-up requests, with team names (families can't read teams).
CREATE OR REPLACE FUNCTION public.my_links()
RETURNS TABLE (link_id uuid, team_name text, child_first_name text, child_last_name text, status text, created_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT fl.id, t.name, fl.child_first_name, fl.child_last_name, fl.status, fl.created_at
  FROM public.family_links fl JOIN public.teams t ON t.id = fl.team_id
  WHERE fl.family_user_id = auth.uid()
  ORDER BY fl.created_at;
$$;

-- 6. Scanning the QR ----------------------------------------------------------------------

-- Same sum as lib/checkin/code.ts: first 40 bits of HMAC-SHA256(secret, 'fp:<step>').
CREATE OR REPLACE FUNCTION public.checkin_code_for_step(p_secret bytea, p_step bigint)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, extensions
AS $$
DECLARE
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_mac bytea := hmac(convert_to('fp:' || p_step::text, 'UTF8'), p_secret, 'sha256');
  v_n bigint := 0;
  v_code text := '';
BEGIN
  FOR i IN 0..4 LOOP
    v_n := v_n * 256 + get_byte(v_mac, i);
  END LOOP;
  FOR i IN 0..7 LOOP
    v_code := v_code || substr(v_alphabet, 1 + ((v_n >> (35 - 5 * i)) & 31)::int, 1);
  END LOOP;
  RETURN v_code;
END;
$$;
REVOKE ALL ON FUNCTION public.checkin_code_for_step(bytea, bigint) FROM PUBLIC, anon, authenticated;

ALTER TABLE public.checkin_attempts DROP CONSTRAINT IF EXISTS checkin_attempts_result_check;
ALTER TABLE public.checkin_attempts ADD CONSTRAINT checkin_attempts_result_check
  CHECK (result IN ('ok', 'expired', 'wrong_session', 'not_rostered', 'outside_window', 'duplicate',
                    'not_allowed', 'bad_code', 'no_team', 'rate_limited'));
CREATE INDEX IF NOT EXISTS checkin_attempts_user_idx ON public.checkin_attempts (auth_user_id, created_at);

-- Results: ok, duplicate, bad_code, not_allowed, no_team, outside_window, rate_limited.
CREATE OR REPLACE FUNCTION public.check_in(p_code text, p_player_id uuid)
RETURNS TABLE (result text, session_id uuid, team_name text, checkin_status text, checked_in_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
  v_now timestamptz := now();
  v_today date := (now() AT TIME ZONE 'Asia/Singapore')::date;
  v_secret bytea;
  v_interval integer;
  v_step bigint;
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_session public.sessions%ROWTYPE;
  v_team record;
  v_status text;
  v_existing public.session_attendance%ROWTYPE;
  v_day_end timestamptz := ((v_today + 1)::timestamp AT TIME ZONE 'Asia/Singapore');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'sign in first' USING ERRCODE = '42501';
  END IF;

  -- Too many wrong tries in 10 minutes: stop guessing.
  IF (SELECT count(*) FROM public.checkin_attempts ca
      WHERE ca.auth_user_id = v_uid AND ca.created_at > v_now - interval '10 minutes'
        AND ca.result IN ('bad_code', 'not_allowed')) >= 10 THEN
    INSERT INTO public.checkin_attempts (player_id, auth_user_id, result) VALUES (NULL, v_uid, 'rate_limited');
    RETURN QUERY SELECT 'rate_limited'::text, NULL::uuid, NULL::text, NULL::text, NULL::timestamptz;
    RETURN;
  END IF;

  -- The login must be a confirmed parent of this player.
  IF NOT EXISTS (SELECT 1 FROM public.family_links fl
                 WHERE fl.family_user_id = v_uid AND fl.player_id = p_player_id AND fl.status = 'confirmed') THEN
    INSERT INTO public.checkin_attempts (player_id, auth_user_id, result) VALUES (NULL, v_uid, 'not_allowed');
    RETURN QUERY SELECT 'not_allowed'::text, NULL::uuid, NULL::text, NULL::text, NULL::timestamptz;
    RETURN;
  END IF;

  -- Current code, or the previous one for 2 minutes after it changes.
  SELECT cs.checkin_secret, cs.interval_seconds INTO v_secret, v_interval FROM public.checkin_settings cs WHERE cs.id;
  v_step := floor(extract(epoch FROM v_now) / v_interval)::bigint;
  IF NOT (v_code = public.checkin_code_for_step(v_secret, v_step)
          OR (extract(epoch FROM v_now) - v_step * v_interval <= 120
              AND v_code = public.checkin_code_for_step(v_secret, v_step - 1))) THEN
    INSERT INTO public.checkin_attempts (player_id, auth_user_id, result) VALUES (p_player_id, v_uid, 'bad_code');
    RETURN QUERY SELECT 'bad_code'::text, NULL::uuid, NULL::text, NULL::text, NULL::timestamptz;
    RETURN;
  END IF;

  -- A session for one of the player's teams that is open for check-in now.
  SELECT s.* INTO v_session
  FROM public.sessions s
  JOIN public.player_teams pt ON pt."teamId" = s.team_id AND pt."playerId" = p_player_id
  WHERE s.source = 'app' AND s.session_date = v_today AND s.status <> 'cancelled'
    AND v_now >= coalesce(s.checkin_opens_at, s.starts_at - interval '30 minutes', '-infinity')
    AND v_now <= coalesce(s.checkin_closes_at, s.ends_at, v_day_end)
  ORDER BY s.starts_at NULLS LAST
  LIMIT 1;

  IF NOT FOUND THEN
    -- No session open now. If one of the player's teams has no session at all
    -- today, start one for it (Elston, 16 Dec); otherwise today's has closed.
    SELECT t.id, t.name INTO v_team
    FROM public.player_teams pt JOIN public.teams t ON t.id = pt."teamId"
    WHERE pt."playerId" = p_player_id
      AND NOT EXISTS (SELECT 1 FROM public.sessions s
                      WHERE s.team_id = t.id AND s.session_date = v_today
                        AND s.source = 'app' AND s.status <> 'cancelled')
    ORDER BY (t.kind = 'fp') DESC, t.name
    LIMIT 1;

    IF NOT FOUND THEN
      IF NOT EXISTS (SELECT 1 FROM public.player_teams pt WHERE pt."playerId" = p_player_id) THEN
        INSERT INTO public.checkin_attempts (player_id, auth_user_id, result) VALUES (p_player_id, v_uid, 'no_team');
        RETURN QUERY SELECT 'no_team'::text, NULL::uuid, NULL::text, NULL::text, NULL::timestamptz;
      ELSE
        INSERT INTO public.checkin_attempts (player_id, auth_user_id, result) VALUES (p_player_id, v_uid, 'outside_window');
        RETURN QUERY SELECT 'outside_window'::text, NULL::uuid, NULL::text, NULL::text, NULL::timestamptz;
      END IF;
      RETURN;
    END IF;

    INSERT INTO public.sessions
      (team_id, session_date, starts_at, ends_at, status, checkin_opens_at, checkin_closes_at, source, created_by)
    VALUES
      (v_team.id, v_today, v_now, NULL, 'open', v_now, v_day_end, 'app', NULL)
    RETURNING * INTO v_session;
  END IF;

  SELECT t.name INTO v_team FROM public.teams t WHERE t.id = v_session.team_id;

  v_status := CASE WHEN v_session.starts_at IS NOT NULL AND v_now > v_session.starts_at + interval '10 minutes'
                   THEN 'late' ELSE 'present' END;

  SELECT * INTO v_existing FROM public.session_attendance sa
  WHERE sa.session_id = v_session.id AND sa.player_id = p_player_id;

  IF FOUND AND v_existing.status IN ('present', 'late') THEN
    INSERT INTO public.checkin_attempts (session_id, player_id, auth_user_id, result)
    VALUES (v_session.id, p_player_id, v_uid, 'duplicate');
    RETURN QUERY SELECT 'duplicate'::text, v_session.id, v_team.name, v_existing.status, v_existing.checked_in_at;
    RETURN;
  END IF;

  IF FOUND THEN
    -- Marked absent or excused earlier (e.g. after confirm), but they're here.
    UPDATE public.session_attendance
    SET status = v_status, method = 'qr', checked_in_at = v_now, recorded_by = NULL, reason = NULL, reason_note = NULL
    WHERE id = v_existing.id;
  ELSE
    INSERT INTO public.session_attendance (session_id, player_id, status, method, checked_in_at, recorded_by)
    VALUES (v_session.id, p_player_id, v_status, 'qr', v_now, NULL);
  END IF;

  INSERT INTO public.checkin_attempts (session_id, player_id, auth_user_id, result)
  VALUES (v_session.id, p_player_id, v_uid, 'ok');

  RETURN QUERY SELECT 'ok'::text, v_session.id, v_team.name, v_status, v_now;
END;
$$;

-- 7. Who can call what -----------------------------------------------------------------

REVOKE ALL ON FUNCTION public.generate_join_code() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.new_join_code(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.join_team(text, text, text, date, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.review_family_link(uuid, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.my_players() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.my_links() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_links() TO authenticated;
REVOKE ALL ON FUNCTION public.check_in(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.new_join_code(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.join_team(text, text, text, date, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.review_family_link(uuid, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_players() TO authenticated;
GRANT EXECUTE ON FUNCTION public.check_in(text, uuid) TO authenticated;
