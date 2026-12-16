-- One check-in QR code for every team and session (Elston, 16 Dec).
--
-- The code still changes every 30 minutes, but it's the same on every coach's
-- phone. When a player scans, the server works out which of their team's
-- sessions it belongs to (family step).
--
-- * checkin_settings: a single row holding the shared secret and the interval.
--   No one reads the table directly; staff get the secret through get_checkin_key().
-- * get_checkin_key(): for staff, and for anyone listed on a team (coach,
--   team manager, volunteer).
--
-- session_secrets and get_session_checkin_key() from 020/021 stay in place
-- (nothing is deleted) but the app stops using them.
--
-- Additive and idempotent.

CREATE TABLE IF NOT EXISTS public.checkin_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  checkin_secret bytea NOT NULL
    DEFAULT decode(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'hex'),
  interval_seconds integer NOT NULL DEFAULT 1800 CHECK (interval_seconds BETWEEN 30 AND 86400),
  rotated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.checkin_settings (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.checkin_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.checkin_settings FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_checkin_key()
RETURNS TABLE (secret_hex text, interval_seconds integer)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT (public.is_staff() OR EXISTS (SELECT 1 FROM public.teams t WHERE public.is_team_staff(t.id))) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT encode(cs.checkin_secret, 'hex'), cs.interval_seconds
  FROM public.checkin_settings cs WHERE cs.id;
END;
$$;

REVOKE ALL ON FUNCTION public.get_checkin_key() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_checkin_key() TO authenticated;
