-- Phase 1, step 3b: Parent mode behind a 4 or 6 digit PIN (Netflix-style).
--
-- The family shares one login. Everyday screens (scan, see players) need no PIN.
-- Parent mode (adding a child, giving consent, changing the PIN) needs the PIN.
--
-- * The PIN is stored as a bcrypt hash (family_accounts.parent_pin_hash, already
--   hidden from clients by 023) and only ever checked here.
-- * Unlocking is tied to this sign-in's Supabase session (the JWT session_id),
--   so unlocking on a parent's phone doesn't unlock a child's phone on the same
--   login. It lasts 30 minutes, or until locked again.
-- * 5 wrong PINs lock Parent mode for 15 minutes.
-- * Forgot the PIN: signing in again with the password (or Google) lets you set
--   a new one (reset_parent_pin checks the sign-in is less than 10 minutes old).
--
-- Additive and idempotent.

ALTER TABLE public.family_accounts
  ADD COLUMN IF NOT EXISTS pin_failed_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pin_locked_until timestamptz;

CREATE TABLE IF NOT EXISTS public.parent_unlocks (
  session_id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.family_accounts(user_id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.parent_unlocks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.parent_unlocks FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.current_auth_session()
RETURNS text
LANGUAGE sql
STABLE
AS $$ SELECT nullif(auth.jwt() ->> 'session_id', '') $$;

-- Is Parent mode unlocked for this sign-in? Also true while no PIN is set yet,
-- so a new family can add their first child before choosing a PIN.
CREATE OR REPLACE FUNCTION public.parent_mode_status()
RETURNS TABLE (has_pin boolean, unlocked boolean, locked_until timestamptz, pin_length integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT fa.parent_pin_hash IS NOT NULL,
         fa.parent_pin_hash IS NULL OR EXISTS (
           SELECT 1 FROM public.parent_unlocks pu
           WHERE pu.session_id = public.current_auth_session() AND pu.user_id = fa.user_id AND pu.expires_at > now()),
         CASE WHEN fa.pin_locked_until > now() THEN fa.pin_locked_until END,
         CASE WHEN fa.parent_pin_hash LIKE '$2%' THEN
           nullif(split_part(fa.parent_pin_hash, '|', 2), '')::int END
  FROM public.family_accounts fa
  WHERE fa.user_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.parent_mode_unlocked()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$ SELECT coalesce((SELECT unlocked FROM public.parent_mode_status()), true) $$;

-- Set the first PIN, or change it while Parent mode is unlocked.
-- Stored as '<bcrypt hash>|<length>' so the pad knows whether to show 4 or 6 dots.
CREATE OR REPLACE FUNCTION public.set_parent_pin(p_pin text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'sign in first' USING ERRCODE = '42501'; END IF;
  IF p_pin !~ '^([0-9]{4}|[0-9]{6})$' THEN
    RAISE EXCEPTION 'PIN must be 4 or 6 digits' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.family_accounts WHERE user_id = v_uid) THEN
    RAISE EXCEPTION 'no family account' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.parent_mode_unlocked() THEN
    RAISE EXCEPTION 'unlock Parent mode first' USING ERRCODE = '42501';
  END IF;

  UPDATE public.family_accounts
  SET parent_pin_hash = crypt(p_pin, gen_salt('bf', 8)) || '|' || length(p_pin),
      pin_failed_count = 0, pin_locked_until = NULL, updated_at = now()
  WHERE user_id = v_uid;

  -- Setting a PIN leaves this sign-in unlocked.
  IF public.current_auth_session() IS NOT NULL THEN
    INSERT INTO public.parent_unlocks (session_id, user_id, expires_at)
    VALUES (public.current_auth_session(), v_uid, now() + interval '30 minutes')
    ON CONFLICT (session_id) DO UPDATE SET expires_at = excluded.expires_at, user_id = excluded.user_id;
  END IF;
END;
$$;

-- Check the PIN. Results: ok, wrong, locked, no_pin.
CREATE OR REPLACE FUNCTION public.verify_parent_pin(p_pin text)
RETURNS TABLE (result text, attempts_left integer, locked_until timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
  v_fa public.family_accounts%ROWTYPE;
  v_session text := public.current_auth_session();
BEGIN
  IF v_uid IS NULL OR v_session IS NULL THEN RAISE EXCEPTION 'sign in first' USING ERRCODE = '42501'; END IF;

  SELECT * INTO v_fa FROM public.family_accounts WHERE user_id = v_uid FOR UPDATE;
  IF NOT FOUND OR v_fa.parent_pin_hash IS NULL THEN
    RETURN QUERY SELECT 'no_pin'::text, NULL::int, NULL::timestamptz; RETURN;
  END IF;
  IF v_fa.pin_locked_until > now() THEN
    RETURN QUERY SELECT 'locked'::text, 0, v_fa.pin_locked_until; RETURN;
  END IF;

  IF crypt(coalesce(p_pin, ''), split_part(v_fa.parent_pin_hash, '|', 1)) = split_part(v_fa.parent_pin_hash, '|', 1) THEN
    UPDATE public.family_accounts SET pin_failed_count = 0, pin_locked_until = NULL WHERE user_id = v_uid;
    INSERT INTO public.parent_unlocks (session_id, user_id, expires_at)
    VALUES (v_session, v_uid, now() + interval '30 minutes')
    ON CONFLICT (session_id) DO UPDATE SET expires_at = excluded.expires_at, user_id = excluded.user_id;
    DELETE FROM public.parent_unlocks WHERE expires_at < now() - interval '1 day';
    RETURN QUERY SELECT 'ok'::text, 5, NULL::timestamptz; RETURN;
  END IF;

  IF v_fa.pin_failed_count + 1 >= 5 THEN
    UPDATE public.family_accounts
    SET pin_failed_count = 0, pin_locked_until = now() + interval '15 minutes' WHERE user_id = v_uid;
    RETURN QUERY SELECT 'locked'::text, 0, now() + interval '15 minutes'; RETURN;
  END IF;

  UPDATE public.family_accounts SET pin_failed_count = pin_failed_count + 1 WHERE user_id = v_uid;
  RETURN QUERY SELECT 'wrong'::text, 5 - (v_fa.pin_failed_count + 1), NULL::timestamptz;
END;
$$;

CREATE OR REPLACE FUNCTION public.lock_parent_mode()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$ DELETE FROM public.parent_unlocks WHERE session_id = public.current_auth_session(); $$;

-- Forgot the PIN: allowed only right after a fresh password or Google sign-in.
CREATE OR REPLACE FUNCTION public.reset_parent_pin(p_pin text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_signed_in timestamptz;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'sign in first' USING ERRCODE = '42501'; END IF;
  -- auth.sessions.created_at is when this sign-in happened; refreshing a token doesn't change it.
  SELECT s.created_at INTO v_signed_in FROM auth.sessions s
  WHERE s.id::text = public.current_auth_session() AND s.user_id = v_uid;
  IF v_signed_in IS NULL OR v_signed_in < now() - interval '10 minutes' THEN
    RAISE EXCEPTION 'sign in again first' USING ERRCODE = '42501';
  END IF;
  IF p_pin !~ '^([0-9]{4}|[0-9]{6})$' THEN
    RAISE EXCEPTION 'PIN must be 4 or 6 digits' USING ERRCODE = '22023';
  END IF;

  UPDATE public.family_accounts
  SET parent_pin_hash = crypt(p_pin, gen_salt('bf', 8)) || '|' || length(p_pin),
      pin_failed_count = 0, pin_locked_until = NULL, updated_at = now()
  WHERE user_id = v_uid;
  INSERT INTO public.parent_unlocks (session_id, user_id, expires_at)
  VALUES (public.current_auth_session(), v_uid, now() + interval '30 minutes')
  ON CONFLICT (session_id) DO UPDATE SET expires_at = excluded.expires_at, user_id = excluded.user_id;
END;
$$;

-- Adding a child (and giving consent) is a Parent mode action once a PIN exists.
-- Wraps 023's join_team: same signature, plus the Parent mode check.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'join_team_unchecked' AND pronamespace = 'public'::regnamespace) THEN
    ALTER FUNCTION public.join_team(text, text, text, date, text, text, text) RENAME TO join_team_unchecked;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.join_team_unchecked(text, text, text, date, text, text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.join_team(
  p_code text, p_first_name text, p_last_name text, p_dob date,
  p_relationship text, p_consent_version text, p_display_name text DEFAULT NULL
)
RETURNS TABLE (link_id uuid, team_name text, status text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.parent_mode_unlocked() THEN
    RAISE EXCEPTION 'unlock Parent mode first' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY SELECT * FROM public.join_team_unchecked(
    p_code, p_first_name, p_last_name, p_dob, p_relationship, p_consent_version, p_display_name);
END;
$$;

REVOKE ALL ON FUNCTION public.current_auth_session() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.parent_mode_status() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.parent_mode_unlocked() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_parent_pin(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.verify_parent_pin(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.lock_parent_mode() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reset_parent_pin(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.join_team(text, text, text, date, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_auth_session() TO authenticated;
GRANT EXECUTE ON FUNCTION public.parent_mode_status() TO authenticated;
GRANT EXECUTE ON FUNCTION public.parent_mode_unlocked() TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_parent_pin(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.verify_parent_pin(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.lock_parent_mode() TO authenticated;
GRANT EXECUTE ON FUNCTION public.reset_parent_pin(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.join_team(text, text, text, date, text, text, text) TO authenticated;
