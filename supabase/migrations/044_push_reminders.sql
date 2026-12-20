-- 044 Reminders with web push (Phase 3). Additive.
--
-- How it works:
-- * A phone that turns reminders on saves its push address in push_subscriptions (one login can
--   have several phones). Each login chooses which kinds it wants in notification_prefs.
-- * Messages go into push_outbox. Each one has a dedupe_key, so the same reminder is never queued twice.
-- * Producers:
--     - queue_reminders(), run by pg_cron every hour: training starting within the next few hours,
--       matches tomorrow (sent from early evening), training cancelled today or tomorrow.
--     - triggers: reward approved / given / declined, coach "Seen it" on a skill challenge,
--       a survey opening, a new follow-up for a coach or mentor.
-- * Whenever messages are queued, the database pings the app's /api/push/send (pg_net, async, after
--   commit). That route, using the service key, claims a batch, sends it with the VAPID keys and
--   reports back. Nothing is sent if app_settings.push_send_url is empty.
-- Settings (admin): app_settings.push_send_url, training_reminder_hours (default 3),
-- match_reminder_hour (Singapore hour for "match tomorrow", default 18).

-- 0. pg_net (Supabase: Database > Extensions). Skipped quietly where it isn't available.
DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'pg_net not available: pushes will only go out when /api/push/send is called';
END $$;

-- 1. Settings -------------------------------------------------------------------------------------
ALTER TABLE public.app_settings
  ADD COLUMN IF NOT EXISTS push_send_url text
    CHECK (push_send_url IS NULL OR (push_send_url ~ '^https://' AND length(push_send_url) <= 300)),
  ADD COLUMN IF NOT EXISTS training_reminder_hours integer NOT NULL DEFAULT 3
    CHECK (training_reminder_hours BETWEEN 1 AND 12),
  ADD COLUMN IF NOT EXISTS match_reminder_hour integer NOT NULL DEFAULT 18
    CHECK (match_reminder_hour BETWEEN 6 AND 22);

-- 2. Tables ---------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE CHECK (endpoint ~ '^https://' AND length(endpoint) <= 1000),
  p256dh text NOT NULL CHECK (length(p256dh) <= 200),
  auth text NOT NULL CHECK (length(auth) <= 100),
  user_agent text CHECK (length(user_agent) <= 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_sent_at timestamptz
);
CREATE INDEX IF NOT EXISTS push_subscriptions_user ON public.push_subscriptions (user_id);

CREATE TABLE IF NOT EXISTS public.notification_prefs (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  training boolean NOT NULL DEFAULT true,
  matches boolean NOT NULL DEFAULT true,
  updates boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.push_outbox (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('training', 'matches', 'updates')),
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 100),
  body text NOT NULL CHECK (length(body) <= 300),
  url text NOT NULL DEFAULT '/' CHECK (url ~ '^/' AND length(url) <= 300),
  dedupe_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  claimed_at timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  sent_at timestamptz,
  last_error text
);
CREATE INDEX IF NOT EXISTS push_outbox_unsent ON public.push_outbox (created_at) WHERE sent_at IS NULL;

-- Nobody reads or writes these directly: everything goes through the functions below.
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_prefs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_subscriptions, public.notification_prefs, public.push_outbox FROM anon, authenticated;
REVOKE ALL ON SEQUENCE public.push_outbox_id_seq FROM anon, authenticated;

-- 3. A phone turns reminders on or off --------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text,
                                                         p_user_agent text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501'; END IF;
  -- The same phone signing in with another login moves to that login.
  INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  VALUES (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300))
  ON CONFLICT (endpoint) DO UPDATE
    SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth,
        user_agent = EXCLUDED.user_agent, created_at = now();
  INSERT INTO public.notification_prefs (user_id) VALUES (auth.uid()) ON CONFLICT DO NOTHING;
END;
$$;
REVOKE ALL ON FUNCTION public.save_push_subscription(text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_push_subscription(text, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.remove_push_subscription(p_endpoint text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  DELETE FROM public.push_subscriptions WHERE endpoint = p_endpoint AND user_id = auth.uid()
$$;
REVOKE ALL ON FUNCTION public.remove_push_subscription(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_push_subscription(text) TO authenticated;

-- Which kinds this login gets, and whether this phone is already on.
CREATE OR REPLACE FUNCTION public.my_push_prefs(p_endpoint text DEFAULT NULL)
RETURNS TABLE (training boolean, matches boolean, updates boolean, this_device boolean, devices integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(np.training, true), COALESCE(np.matches, true), COALESCE(np.updates, true),
         EXISTS (SELECT 1 FROM public.push_subscriptions s WHERE s.user_id = auth.uid() AND s.endpoint = p_endpoint),
         (SELECT count(*)::int FROM public.push_subscriptions s WHERE s.user_id = auth.uid())
  FROM (SELECT auth.uid() AS uid) me
  LEFT JOIN public.notification_prefs np ON np.user_id = me.uid
  WHERE me.uid IS NOT NULL
$$;
REVOKE ALL ON FUNCTION public.my_push_prefs(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_push_prefs(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_push_prefs(p_training boolean, p_matches boolean, p_updates boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.notification_prefs (user_id, training, matches, updates)
  VALUES (auth.uid(), p_training, p_matches, p_updates)
  ON CONFLICT (user_id) DO UPDATE
    SET training = EXCLUDED.training, matches = EXCLUDED.matches, updates = EXCLUDED.updates, updated_at = now();
END;
$$;
REVOKE ALL ON FUNCTION public.set_push_prefs(boolean, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_push_prefs(boolean, boolean, boolean) TO authenticated;

-- 4. Queueing (internal) ----------------------------------------------------------------------------
-- Queues only for logins that have a phone switched on and haven't turned that kind off.
CREATE OR REPLACE FUNCTION public.queue_push(p_user uuid, p_category text, p_title text, p_body text,
                                             p_url text, p_key text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_user IS NULL THEN RETURN; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.push_subscriptions WHERE user_id = p_user) THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM public.notification_prefs np WHERE np.user_id = p_user AND NOT CASE p_category
               WHEN 'training' THEN np.training WHEN 'matches' THEN np.matches ELSE np.updates END) THEN
    RETURN;
  END IF;
  INSERT INTO public.push_outbox (user_id, category, title, body, url, dedupe_key)
  VALUES (p_user, p_category, left(p_title, 100), left(COALESCE(p_body, ''), 300), COALESCE(p_url, '/'), p_key)
  ON CONFLICT (dedupe_key) DO NOTHING;
END;
$$;
REVOKE ALL ON FUNCTION public.queue_push(uuid, text, text, text, text, text) FROM PUBLIC, anon, authenticated;

-- Asks the app to send what's waiting. Async: pg_net sends the request after this transaction commits.
CREATE OR REPLACE FUNCTION public.kick_push_send()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_url text;
BEGIN
  SELECT push_send_url INTO v_url FROM public.app_settings LIMIT 1;
  IF v_url IS NULL OR to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') IS NULL THEN RETURN; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.push_outbox WHERE sent_at IS NULL AND attempts < 3) THEN RETURN; END IF;
  EXECUTE 'SELECT net.http_post(url := $1, body := ''{}''::jsonb, headers := ''{"Content-Type":"application/json"}''::jsonb, timeout_milliseconds := 10000)'
    USING v_url;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'push kick failed: %', SQLERRM;   -- never block the change that queued the message
END;
$$;
REVOKE ALL ON FUNCTION public.kick_push_send() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.push_outbox_kick()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.kick_push_send();
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.push_outbox_kick() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS push_outbox_kick ON public.push_outbox;
CREATE TRIGGER push_outbox_kick AFTER INSERT ON public.push_outbox
  FOR EACH STATEMENT EXECUTE FUNCTION public.push_outbox_kick();

-- Display name for a child in a message.
CREATE OR REPLACE FUNCTION public.push_child_name(p_player uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(NULLIF(btrim(p."preferredName"), ''), p."firstName") FROM public.players p WHERE p.id = p_player
$$;
REVOKE ALL ON FUNCTION public.push_child_name(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.push_clock(p_time time)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE WHEN p_time IS NULL THEN NULL
    ELSE ltrim(to_char(p_time, 'HH12'), '0') || CASE WHEN extract(minute FROM p_time) = 0 THEN ''
         ELSE to_char(p_time, ':MI') END || CASE WHEN p_time < '12:00' THEN 'am' ELSE 'pm' END END
$$;

-- 5. Hourly reminders -----------------------------------------------------------------------------
-- One message per family login, team, day and kind (siblings in the same team share one message).
CREATE OR REPLACE FUNCTION public.queue_reminders()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamp := now() AT TIME ZONE 'Asia/Singapore';
  v_today date := (now() AT TIME ZONE 'Asia/Singapore')::date;
  v_hours integer;
  v_match_hour integer;
  v_before integer;
  r record;
BEGIN
  SELECT training_reminder_hours, match_reminder_hour INTO v_hours, v_match_hour FROM public.app_settings LIMIT 1;
  v_hours := COALESCE(v_hours, 3);
  v_match_hour := COALESCE(v_match_hour, 18);
  SELECT count(*) INTO v_before FROM public.push_outbox;

  FOR r IN
    WITH fam AS (
      -- Only logins with a phone switched on: keeps this cheap.
      SELECT DISTINCT fl.family_user_id AS uid, fl.player_id, pt."teamId" AS team_id
      FROM public.family_links fl
      JOIN public.player_teams pt ON pt."playerId" = fl.player_id
      WHERE fl.status = 'confirmed' AND fl.player_id IS NOT NULL
        AND EXISTS (SELECT 1 FROM public.push_subscriptions s WHERE s.user_id = fl.family_user_id)
    ),
    items AS (
      SELECT f.uid, f.player_id, f.team_id, t.name AS team_name, u.*
      FROM (SELECT DISTINCT team_id FROM fam) ft
      CROSS JOIN LATERAL public.team_upcoming(ft.team_id, 2) u
      JOIN fam f ON f.team_id = ft.team_id
      JOIN public.teams t ON t.id = ft.team_id
    )
    SELECT i.uid, i.team_id, i.team_name, i.item_date, i.kind, i.starts_at, i.ends_at, i.location, i.opponent,
           i.title, i.cancelled,
           string_agg(public.push_child_name(i.player_id), ' and ' ORDER BY public.push_child_name(i.player_id)) AS names
    FROM items i
    WHERE NOT EXISTS (SELECT 1 FROM public.absence_notices n
                      WHERE n.player_id = i.player_id AND n.team_id = i.team_id AND n.notice_date = i.item_date)
    GROUP BY 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11
  LOOP
    IF r.cancelled THEN
      PERFORM public.queue_push(r.uid, 'training',
        'No training ' || CASE WHEN r.item_date = v_today THEN 'today' ELSE 'tomorrow' END,
        r.team_name || ' training is cancelled ' || CASE WHEN r.item_date = v_today THEN 'today.' ELSE 'tomorrow.' END,
        '/family/schedule', 'cancel:' || r.uid || ':' || r.team_id || ':' || r.item_date);
    ELSIF r.kind = 'training' AND r.item_date = v_today AND r.starts_at IS NOT NULL
          AND (r.item_date + r.starts_at) > v_now
          AND (r.item_date + r.starts_at) <= v_now + make_interval(hours => v_hours) THEN
      PERFORM public.queue_push(r.uid, 'training', 'Training today',
        r.names || ': ' || r.team_name || ' at ' || public.push_clock(r.starts_at)
          || COALESCE(', ' || NULLIF(btrim(r.location), ''), '') || '. Can''t come? Let the coach know in the app.',
        '/family/schedule', 'training:' || r.uid || ':' || r.team_id || ':' || r.item_date || ':' || r.starts_at);
    ELSIF r.kind = 'match' AND r.item_date = v_today + 1 AND extract(hour FROM v_now) >= v_match_hour THEN
      PERFORM public.queue_push(r.uid, 'matches', 'Match tomorrow',
        r.names || ': ' || r.team_name || COALESCE(' v ' || NULLIF(btrim(r.opponent), ''), '')
          || COALESCE(' at ' || public.push_clock(r.starts_at), '')
          || COALESCE(', ' || NULLIF(btrim(r.location), ''), '') || '.',
        '/family/schedule', 'match:' || r.uid || ':' || r.team_id || ':' || r.item_date || ':'
          || COALESCE(r.starts_at::text, '') || ':' || COALESCE(r.opponent, ''));
    END IF;
  END LOOP;

  -- Keep the outbox small.
  DELETE FROM public.push_outbox WHERE created_at < now() - interval '30 days';
  PERFORM public.kick_push_send();   -- also retries anything that failed last time
  RETURN (SELECT count(*) FROM public.push_outbox) - v_before;
END;
$$;
REVOKE ALL ON FUNCTION public.queue_reminders() FROM PUBLIC, anon, authenticated;

-- 6. Updates as they happen -------------------------------------------------------------------------
-- Every confirmed family login for a child.
CREATE OR REPLACE FUNCTION public.push_families_of(p_player uuid)
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT DISTINCT family_user_id FROM public.family_links WHERE player_id = p_player AND status = 'confirmed'
$$;
REVOKE ALL ON FUNCTION public.push_families_of(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.push_on_reward_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid;
  v_title text;
  v_name text := public.push_child_name(NEW.player_id);
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status OR NEW.status NOT IN ('approved', 'given', 'declined') THEN
    RETURN NEW;
  END IF;
  SELECT title INTO v_title FROM public.rewards WHERE id = NEW.reward_id;
  FOR v_uid IN SELECT public.push_families_of(NEW.player_id) LOOP
    PERFORM public.queue_push(v_uid, 'updates',
      CASE NEW.status WHEN 'approved' THEN 'Reward approved' WHEN 'given' THEN 'Reward handed over'
                      ELSE 'Reward not approved' END,
      CASE NEW.status WHEN 'approved' THEN v_name || ' can collect "' || v_title || '" from the coach.'
                      WHEN 'given' THEN v_name || ' got "' || v_title || '". Enjoy!'
                      ELSE '"' || v_title || '" for ' || v_name || ' wasn''t approved. The points are back.' END,
      '/family/rewards/' || NEW.player_id, 'reward:' || NEW.id || ':' || NEW.status || ':' || v_uid);
  END LOOP;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.push_on_reward_request() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS push_on_reward_request ON public.reward_requests;
CREATE TRIGGER push_on_reward_request AFTER UPDATE OF status ON public.reward_requests
  FOR EACH ROW EXECUTE FUNCTION public.push_on_reward_request();

CREATE OR REPLACE FUNCTION public.push_on_challenge_checked()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid;
  c record;
BEGIN
  IF NEW.status <> 'checked' OR (TG_OP = 'UPDATE' AND OLD.status = 'checked') THEN RETURN NEW; END IF;
  SELECT title, points INTO c FROM public.skill_challenges WHERE id = NEW.challenge_id;
  FOR v_uid IN SELECT public.push_families_of(NEW.player_id) LOOP
    PERFORM public.queue_push(v_uid, 'updates', 'Skill challenge done!',
      'The coach saw ' || public.push_child_name(NEW.player_id) || ' do "' || c.title || '"'
        || CASE WHEN c.points > 0 THEN ': +' || c.points || ' points.' ELSE '.' END,
      '/family/challenges/' || NEW.player_id, 'challenge:' || NEW.challenge_id || ':' || NEW.player_id || ':' || v_uid);
  END LOOP;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.push_on_challenge_checked() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS push_on_challenge_checked ON public.challenge_marks;
CREATE TRIGGER push_on_challenge_checked AFTER INSERT OR UPDATE OF status ON public.challenge_marks
  FOR EACH ROW EXECUTE FUNCTION public.push_on_challenge_checked();

-- A survey opening: every family with a child in that team (or the whole club).
CREATE OR REPLACE FUNCTION public.push_on_survey_open()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
BEGIN
  IF NEW.status <> 'open' OR (TG_OP = 'UPDATE' AND OLD.status = 'open') THEN RETURN NEW; END IF;
  FOR r IN
    SELECT fl.family_user_id AS uid, min(fl.player_id::text)::uuid AS player_id
    FROM public.family_links fl
    WHERE fl.status = 'confirmed' AND fl.player_id IS NOT NULL
      AND (NEW.team_id IS NULL OR EXISTS (SELECT 1 FROM public.player_teams pt
                                          WHERE pt."playerId" = fl.player_id AND pt."teamId" = NEW.team_id))
    GROUP BY fl.family_user_id
  LOOP
    PERFORM public.queue_push(r.uid, 'updates', 'New survey',
      '"' || NEW.title || '". It only takes a minute.', '/family', 'survey:' || NEW.id || ':' || r.uid);
  END LOOP;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.push_on_survey_open() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS push_on_survey_open ON public.surveys;
CREATE TRIGGER push_on_survey_open AFTER INSERT OR UPDATE OF status ON public.surveys
  FOR EACH ROW EXECUTE FUNCTION public.push_on_survey_open();

-- Staff: a new follow-up (2 missed sessions or feeling low) for the person it's assigned to.
CREATE OR REPLACE FUNCTION public.push_on_player_alert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text;
BEGIN
  IF NEW.status <> 'open' OR NEW.assigned_to IS NULL THEN RETURN NEW; END IF;
  SELECT COALESCE(NULLIF(btrim(p."preferredName"), ''), p."firstName") || ' ' || p."lastName" INTO v_name
  FROM public.players p WHERE p.id = NEW.player_id;
  PERFORM public.queue_push(NEW.assigned_to, 'updates', 'Follow-up: ' || v_name,
    CASE WHEN NEW.kind = 'low_wellbeing' THEN v_name || ' said they''re feeling low today.'
         ELSE v_name || ' has missed ' || NEW.missed_count || ' sessions in a row.' END,
    '/coach', 'alert:' || NEW.id);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.push_on_player_alert() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS push_on_player_alert ON public.player_alerts;
CREATE TRIGGER push_on_player_alert AFTER INSERT ON public.player_alerts
  FOR EACH ROW EXECUTE FUNCTION public.push_on_player_alert();

-- 7. For the send route (service key only) ------------------------------------------------------------
-- Claims up to p_limit waiting messages and returns one row per phone to send to.
CREATE OR REPLACE FUNCTION public.claim_push_batch(p_limit integer DEFAULT 100)
RETURNS TABLE (outbox_id bigint, title text, body text, url text, tag text,
               endpoint text, p256dh text, auth text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  WITH claimed AS (
    UPDATE public.push_outbox o
    SET claimed_at = now(), attempts = o.attempts + 1
    WHERE o.id IN (SELECT x.id FROM public.push_outbox x
                   WHERE x.sent_at IS NULL AND x.attempts < 3
                     AND (x.claimed_at IS NULL OR x.claimed_at < now() - interval '5 minutes')
                   ORDER BY x.id
                   LIMIT LEAST(GREATEST(p_limit, 1), 500)
                   FOR UPDATE SKIP LOCKED)
    RETURNING o.id, o.user_id, o.title, o.body, o.url, o.category
  )
  SELECT c.id, c.title, c.body, c.url, c.category, s.endpoint, s.p256dh, s.auth
  FROM claimed c JOIN public.push_subscriptions s ON s.user_id = c.user_id;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_push_batch(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_push_batch(integer) TO service_role;

-- Reports back: which messages reached at least one phone, which phones are gone (404/410), errors.
CREATE OR REPLACE FUNCTION public.finish_push_batch(p_sent bigint[], p_failed bigint[], p_gone text[],
                                                    p_error text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.push_outbox SET sent_at = now(), last_error = NULL WHERE id = ANY (p_sent);
  UPDATE public.push_outbox SET last_error = left(p_error, 300), claimed_at = NULL
  WHERE id = ANY (p_failed) AND sent_at IS NULL;
  DELETE FROM public.push_subscriptions WHERE endpoint = ANY (p_gone);
  UPDATE public.push_subscriptions s SET last_sent_at = now()
  WHERE s.user_id IN (SELECT user_id FROM public.push_outbox WHERE id = ANY (p_sent));
END;
$$;
REVOKE ALL ON FUNCTION public.finish_push_batch(bigint[], bigint[], text[], text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finish_push_batch(bigint[], bigint[], text[], text) TO service_role;

-- "Send me a test" from the reminders page. At most one a minute per login.
CREATE OR REPLACE FUNCTION public.send_test_push()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.push_subscriptions WHERE user_id = auth.uid()) THEN RETURN false; END IF;
  INSERT INTO public.push_outbox (user_id, category, title, body, url, dedupe_key)
  VALUES (auth.uid(), 'updates', 'Reminders are on', 'This is what a Football Plus reminder looks like.', '/',
          'test:' || auth.uid() || ':' || to_char(now(), 'YYYYMMDDHH24MI'))
  ON CONFLICT (dedupe_key) DO NOTHING;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.send_test_push() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_test_push() TO authenticated;

-- Admin settings for reminders.
CREATE OR REPLACE FUNCTION public.set_push_settings(p_send_url text, p_training_hours integer, p_match_hour integer)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_staff_role(ARRAY['admin']) THEN RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501'; END IF;
  UPDATE public.app_settings
  SET push_send_url = NULLIF(btrim(p_send_url), ''), training_reminder_hours = p_training_hours,
      match_reminder_hour = p_match_hour, updated_at = now();
END;
$$;
REVOKE ALL ON FUNCTION public.set_push_settings(text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_push_settings(text, integer, integer) TO authenticated;

-- Admin: how many phones are switched on (no names).
CREATE OR REPLACE FUNCTION public.push_overview()
RETURNS TABLE (family_logins integer, staff_logins integer, phones integer, sent_7_days integer, waiting integer,
               last_error text, push_send_url text, training_reminder_hours integer, match_reminder_hour integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    (SELECT count(DISTINCT s.user_id)::int FROM public.push_subscriptions s
      WHERE EXISTS (SELECT 1 FROM public.family_accounts f WHERE f.user_id = s.user_id)),
    (SELECT count(DISTINCT s.user_id)::int FROM public.push_subscriptions s
      WHERE EXISTS (SELECT 1 FROM public.users u WHERE u.id = s.user_id)),
    (SELECT count(*)::int FROM public.push_subscriptions),
    (SELECT count(*)::int FROM public.push_outbox WHERE sent_at > now() - interval '7 days'),
    (SELECT count(*)::int FROM public.push_outbox WHERE sent_at IS NULL AND attempts < 3),
    (SELECT o.last_error FROM public.push_outbox o WHERE o.last_error IS NOT NULL ORDER BY o.id DESC LIMIT 1),
    a.push_send_url, a.training_reminder_hours, a.match_reminder_hour
  FROM (SELECT * FROM public.app_settings LIMIT 1) a
  WHERE public.has_staff_role(ARRAY['admin'])
$$;
REVOKE ALL ON FUNCTION public.push_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.push_overview() TO authenticated;

-- 8. Hourly job, on the hour (cheap: does nothing until phones are switched on) --------------------
DO $$
BEGIN
  IF to_regnamespace('cron') IS NOT NULL THEN
    PERFORM cron.schedule('fp-push-reminders', '0 * * * *', 'SELECT public.queue_reminders()');
  END IF;
END $$;
