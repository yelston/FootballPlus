-- 047 STAY in the Game, simple version (Elston 21 Dec: reuse what exists). Additive.
-- STAY teams are normal teams marked is_stay; players join with the usual family login and team code,
-- check in by QR, answer the wellbeing faces, earn superhero points and take leadership roles.
-- New here:
-- * Age group for the year from date of birth (age on 1 January): Under-16 (13 to 15) or 16+ (16 to 19).
-- * Get-started session: a player's first STAY check-in counts; staff can also tick it (paper days).
-- * WEMWBS: an admin pastes the 14 licensed statements, the 5 answers and the copyright line from FP's
--   licence pack. The app shows them unchanged, scores 14 to 70, keeps answers under the player ID,
--   and works out the change from the player's first score. Low band or a drop of 6+ opens a quiet
--   follow-up for the STAY programme lead. Names and scores: admins and the STAY lead only.

-- 1. Settings -------------------------------------------------------------------------------------
ALTER TABLE public.teams ADD COLUMN IF NOT EXISTS is_stay boolean NOT NULL DEFAULT false;

ALTER TABLE public.app_settings
  ADD COLUMN IF NOT EXISTS stay_lead_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS wemwbs_statements text[]
    CHECK (wemwbs_statements IS NULL OR array_length(wemwbs_statements, 1) = 14),
  ADD COLUMN IF NOT EXISTS wemwbs_answers text[]
    CHECK (wemwbs_answers IS NULL OR array_length(wemwbs_answers, 1) = 5),
  ADD COLUMN IF NOT EXISTS wemwbs_intro text CHECK (length(wemwbs_intro) <= 600),
  ADD COLUMN IF NOT EXISTS wemwbs_copyright text CHECK (length(wemwbs_copyright) <= 400),
  ADD COLUMN IF NOT EXISTS wemwbs_licensed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS wemwbs_low_max integer NOT NULL DEFAULT 42 CHECK (wemwbs_low_max BETWEEN 14 AND 70),
  ADD COLUMN IF NOT EXISTS wemwbs_high_min integer NOT NULL DEFAULT 60 CHECK (wemwbs_high_min BETWEEN 14 AND 70),
  ADD COLUMN IF NOT EXISTS wemwbs_round_label text CHECK (length(wemwbs_round_label) <= 60),
  ADD COLUMN IF NOT EXISTS wemwbs_round_until date;     -- finals-day round open until this date

-- Is this login the STAY programme lead (or an admin)? They alone see WEMWBS names and scores.
CREATE OR REPLACE FUNCTION public.is_stay_lead()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_staff_role(ARRAY['admin'])
      OR EXISTS (SELECT 1 FROM public.app_settings WHERE stay_lead_id = auth.uid())
$$;
REVOKE ALL ON FUNCTION public.is_stay_lead() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_stay_lead() TO authenticated;

-- Under-16 or 16+ for a year, by age on 1 January. NULL outside 13 to 19.
CREATE OR REPLACE FUNCTION public.stay_age_group(p_dob date, p_year integer DEFAULT NULL)
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT CASE
    WHEN p_dob IS NULL THEN NULL
    WHEN a BETWEEN 13 AND 15 THEN 'U16'
    WHEN a BETWEEN 16 AND 19 THEN '16+'
  END
  FROM (SELECT extract(year FROM age(make_date(COALESCE(p_year, extract(year FROM now() AT TIME ZONE 'Asia/Singapore')::int), 1, 1),
                                     p_dob))::int AS a) x
$$;
GRANT EXECUTE ON FUNCTION public.stay_age_group(date, integer) TO authenticated;

-- Admin: which teams are STAY, who leads it, and the WEMWBS text from the licence pack.
CREATE OR REPLACE FUNCTION public.set_stay_team(p_team_id uuid, p_is_stay boolean)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_staff_role(ARRAY['admin']) THEN RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501'; END IF;
  UPDATE public.teams SET is_stay = p_is_stay WHERE id = p_team_id;
  RETURN p_is_stay;
END;
$$;
REVOKE ALL ON FUNCTION public.set_stay_team(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_stay_team(uuid, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.save_stay_settings(p_lead uuid, p_statements text[], p_answers text[], p_intro text,
                                                     p_copyright text, p_licensed boolean, p_low_max integer,
                                                     p_high_min integer, p_round_label text, p_round_until date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_st text[];
  v_an text[];
BEGIN
  IF NOT public.has_staff_role(ARRAY['admin']) THEN RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501'; END IF;
  SELECT array_agg(btrim(s) ORDER BY n) INTO v_st FROM unnest(p_statements) WITH ORDINALITY t(s, n) WHERE NULLIF(btrim(s), '') IS NOT NULL;
  SELECT array_agg(btrim(s) ORDER BY n) INTO v_an FROM unnest(p_answers) WITH ORDINALITY t(s, n) WHERE NULLIF(btrim(s), '') IS NOT NULL;
  IF v_st IS NOT NULL AND array_length(v_st, 1) <> 14 THEN RAISE EXCEPTION 'needs all 14 statements' USING ERRCODE = '22023'; END IF;
  IF v_an IS NOT NULL AND array_length(v_an, 1) <> 5 THEN RAISE EXCEPTION 'needs all 5 answers' USING ERRCODE = '22023'; END IF;
  IF p_licensed AND (v_st IS NULL OR v_an IS NULL OR NULLIF(btrim(p_copyright), '') IS NULL) THEN
    RAISE EXCEPTION 'add the statements, answers and copyright line first' USING ERRCODE = '22023';
  END IF;
  -- The wording can't change once players have answered (the licence fixes it anyway).
  IF EXISTS (SELECT 1 FROM public.wemwbs_checks)
     AND EXISTS (SELECT 1 FROM public.app_settings a WHERE a.wemwbs_statements IS DISTINCT FROM v_st OR a.wemwbs_answers IS DISTINCT FROM v_an) THEN
    RAISE EXCEPTION 'statements are locked once answered' USING ERRCODE = '22023';
  END IF;
  UPDATE public.app_settings
  SET stay_lead_id = p_lead, wemwbs_statements = v_st, wemwbs_answers = v_an,
      wemwbs_intro = NULLIF(btrim(p_intro), ''), wemwbs_copyright = NULLIF(btrim(p_copyright), ''),
      wemwbs_licensed = p_licensed, wemwbs_low_max = p_low_max, wemwbs_high_min = p_high_min,
      wemwbs_round_label = NULLIF(btrim(p_round_label), ''), wemwbs_round_until = p_round_until, updated_at = now();
END;
$$;

-- 2. Get-started session ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.stay_get_started (
  player_id uuid PRIMARY KEY REFERENCES public.players(id) ON DELETE CASCADE,
  started_on date NOT NULL,
  marked_by uuid REFERENCES public.users(id) ON DELETE SET NULL,   -- NULL = from their first check-in
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.stay_get_started ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.stay_get_started FROM anon, authenticated;
GRANT SELECT ON public.stay_get_started TO authenticated;
DROP POLICY IF EXISTS "Staff read get-started" ON public.stay_get_started;
CREATE POLICY "Staff read get-started" ON public.stay_get_started FOR SELECT TO authenticated USING (public.is_staff());

-- First present check-in at a STAY team's session = get-started session.
CREATE OR REPLACE FUNCTION public.stay_mark_get_started()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'present' THEN
    INSERT INTO public.stay_get_started (player_id, started_on)
    SELECT NEW.player_id, s.session_date
    FROM public.sessions s JOIN public.teams t ON t.id = s.team_id
    WHERE s.id = NEW.session_id AND t.is_stay
    ON CONFLICT (player_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.stay_mark_get_started() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS stay_mark_get_started ON public.session_attendance;
CREATE TRIGGER stay_mark_get_started AFTER INSERT OR UPDATE OF status ON public.session_attendance
  FOR EACH ROW EXECUTE FUNCTION public.stay_mark_get_started();

CREATE OR REPLACE FUNCTION public.set_get_started(p_player_id uuid, p_on date)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.can_give_points(p_player_id) THEN RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501'; END IF;
  IF p_on IS NULL THEN
    DELETE FROM public.stay_get_started WHERE player_id = p_player_id;
    RETURN false;
  END IF;
  INSERT INTO public.stay_get_started (player_id, started_on, marked_by) VALUES (p_player_id, p_on, auth.uid())
  ON CONFLICT (player_id) DO UPDATE SET started_on = EXCLUDED.started_on, marked_by = EXCLUDED.marked_by;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.set_get_started(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_get_started(uuid, date) TO authenticated;

-- 3. WEMWBS -----------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.wemwbs_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  occasion text NOT NULL CHECK (occasion IN ('joining', 'round', 'paper')),
  round_label text CHECK (length(round_label) <= 60),
  answers smallint[] CHECK (answers IS NULL OR (array_length(answers, 1) = 14 AND 1 <= ALL (answers) AND 5 >= ALL (answers))),
  total integer NOT NULL CHECK (total BETWEEN 14 AND 70),
  taken_on date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Singapore')::date,
  entered_by uuid REFERENCES public.users(id) ON DELETE SET NULL,  -- staff typing in a paper form
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS wemwbs_checks_player ON public.wemwbs_checks (player_id, taken_on);
ALTER TABLE public.wemwbs_checks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wemwbs_checks FROM anon, authenticated;   -- only through the functions below

-- Settings read by the app (no names).
CREATE OR REPLACE FUNCTION public.stay_settings()
RETURNS TABLE (stay_lead_id uuid, statements text[], answers text[], intro text, copyright text, licensed boolean,
               low_max integer, high_min integer, round_label text, round_until date, answered integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT a.stay_lead_id, a.wemwbs_statements, a.wemwbs_answers, a.wemwbs_intro, a.wemwbs_copyright, a.wemwbs_licensed,
         a.wemwbs_low_max, a.wemwbs_high_min, a.wemwbs_round_label, a.wemwbs_round_until,
         (SELECT count(*)::int FROM public.wemwbs_checks)
  FROM public.app_settings a
  WHERE public.is_staff()
  LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.stay_settings() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stay_settings() TO authenticated;

-- Is a check due for this STAY player? 'joining' if they've never done one; 'round' while a round is
-- open and they haven't done it; NULL otherwise. At most 5 a year.
CREATE OR REPLACE FUNCTION public.wemwbs_due(p_player_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN NOT a.wemwbs_licensed THEN NULL
    WHEN NOT EXISTS (SELECT 1 FROM public.player_teams pt JOIN public.teams t ON t.id = pt."teamId"
                     WHERE pt."playerId" = p_player_id AND t.is_stay) THEN NULL
    WHEN (SELECT count(*) FROM public.wemwbs_checks c WHERE c.player_id = p_player_id
          AND c.taken_on > (now() AT TIME ZONE 'Asia/Singapore')::date - 365) >= 5 THEN NULL
    WHEN NOT EXISTS (SELECT 1 FROM public.wemwbs_checks c WHERE c.player_id = p_player_id) THEN 'joining'
    WHEN a.wemwbs_round_until >= (now() AT TIME ZONE 'Asia/Singapore')::date
         AND NOT EXISTS (SELECT 1 FROM public.wemwbs_checks c WHERE c.player_id = p_player_id
                         AND c.round_label IS NOT DISTINCT FROM a.wemwbs_round_label AND c.occasion = 'round') THEN 'round'
  END
  FROM public.app_settings a
  LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.wemwbs_due(uuid) FROM PUBLIC, anon, authenticated;

-- Family/player: the checks due for their STAY children, with the licensed text to show.
CREATE OR REPLACE FUNCTION public.family_wemwbs()
RETURNS TABLE (player_id uuid, first_name text, preferred_name text, due text, round_label text,
               statements text[], answers text[], intro text, copyright text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id, p."firstName", p."preferredName", d.due,
         CASE WHEN d.due = 'round' THEN a.wemwbs_round_label END,
         a.wemwbs_statements, a.wemwbs_answers, a.wemwbs_intro, a.wemwbs_copyright
  FROM (SELECT DISTINCT fl.player_id FROM public.family_links fl
        WHERE fl.family_user_id = auth.uid() AND fl.status = 'confirmed' AND fl.player_id IS NOT NULL) k
  JOIN public.players p ON p.id = k.player_id
  CROSS JOIN LATERAL (SELECT public.wemwbs_due(p.id) AS due) d
  CROSS JOIN (SELECT * FROM public.app_settings LIMIT 1) a
  WHERE d.due IS NOT NULL
$$;
REVOKE ALL ON FUNCTION public.family_wemwbs() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.family_wemwbs() TO authenticated;

-- Opens a quiet follow-up for the STAY lead (else the team's main coach) without the score in it.
CREATE OR REPLACE FUNCTION public.wemwbs_flag(p_player_id uuid, p_total integer)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  a record;
  v_prev integer;
BEGIN
  SELECT * INTO a FROM public.app_settings LIMIT 1;
  SELECT c.total INTO v_prev FROM public.wemwbs_checks c WHERE c.player_id = p_player_id
  ORDER BY c.taken_on DESC, c.created_at DESC OFFSET 1 LIMIT 1;   -- the one before the newest
  IF p_total > a.wemwbs_low_max AND (v_prev IS NULL OR v_prev - p_total < 6) THEN RETURN false; END IF;
  IF EXISTS (SELECT 1 FROM public.player_alerts WHERE player_id = p_player_id AND kind = 'wemwbs' AND status = 'open') THEN
    RETURN true;
  END IF;
  INSERT INTO public.player_alerts (kind, player_id, team_id, assigned_to, missed_count)
  SELECT 'wemwbs', p_player_id, t.id, COALESCE(a.stay_lead_id, t."mainCoachId"), 0
  FROM (SELECT NULL) x
  LEFT JOIN LATERAL (SELECT t.id, t."mainCoachId" FROM public.player_teams pt JOIN public.teams t ON t.id = pt."teamId"
                     WHERE pt."playerId" = p_player_id AND t.is_stay LIMIT 1) t ON true;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.wemwbs_flag(uuid, integer) FROM PUBLIC, anon, authenticated;

ALTER TABLE public.player_alerts DROP CONSTRAINT IF EXISTS player_alerts_kind_check;
ALTER TABLE public.player_alerts ADD CONSTRAINT player_alerts_kind_check
  CHECK (kind IN ('missed_sessions', 'low_wellbeing', 'wemwbs'));

-- Player (through the family login) answers all 14. Returns nothing about the score.
CREATE OR REPLACE FUNCTION public.submit_wemwbs(p_player_id uuid, p_answers integer[])
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_due text;
  v_total integer;
BEGIN
  IF NOT public.is_family_of(p_player_id) THEN RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501'; END IF;
  v_due := public.wemwbs_due(p_player_id);
  IF v_due IS NULL THEN RAISE EXCEPTION 'not due' USING ERRCODE = '22023'; END IF;
  IF array_length(p_answers, 1) IS DISTINCT FROM 14 OR NOT (1 <= ALL (p_answers) AND 5 >= ALL (p_answers)) THEN
    RAISE EXCEPTION 'answer all 14' USING ERRCODE = '22023';
  END IF;
  SELECT sum(x) INTO v_total FROM unnest(p_answers) x;
  INSERT INTO public.wemwbs_checks (player_id, occasion, round_label, answers, total)
  SELECT p_player_id, v_due, CASE WHEN v_due = 'round' THEN a.wemwbs_round_label END, p_answers::smallint[], v_total
  FROM public.app_settings a LIMIT 1;
  PERFORM public.wemwbs_flag(p_player_id, v_total);
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.submit_wemwbs(uuid, integer[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_wemwbs(uuid, integer[]) TO authenticated;

-- STAY lead / admin: type in a paper form's total.
CREATE OR REPLACE FUNCTION public.enter_wemwbs_paper(p_player_id uuid, p_total integer, p_taken_on date, p_round_label text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF NOT public.is_stay_lead() THEN RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.wemwbs_checks (player_id, occasion, round_label, total, taken_on, entered_by)
  VALUES (p_player_id, 'paper', NULLIF(btrim(p_round_label), ''), p_total, p_taken_on, auth.uid())
  RETURNING id INTO v_id;
  PERFORM public.wemwbs_flag(p_player_id, p_total);
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.enter_wemwbs_paper(uuid, integer, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enter_wemwbs_paper(uuid, integer, date, text) TO authenticated;

-- 4. The STAY page -----------------------------------------------------------------------------------
-- Every player on a STAY team: age group this year, get-started, and (lead/admin only) WEMWBS first,
-- latest and change. Other staff get NULL in the WEMWBS columns and a done/not-done count.
CREATE OR REPLACE FUNCTION public.stay_players()
RETURNS TABLE (player_id uuid, name text, team_id uuid, team_name text, age_group text, get_started date,
               checks integer, first_total integer, latest_total integer, change integer, band text, due text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH a AS (SELECT * FROM public.app_settings LIMIT 1)
  SELECT p.id, COALESCE(NULLIF(btrim(p."preferredName"), ''), p."firstName") || ' ' || p."lastName",
         t.id, t.name, public.stay_age_group(p.dob), g.started_on,
         (SELECT count(*)::int FROM public.wemwbs_checks c WHERE c.player_id = p.id),
         CASE WHEN public.is_stay_lead() THEN f.total END,
         CASE WHEN public.is_stay_lead() THEN l.total END,
         CASE WHEN public.is_stay_lead() AND f.id <> l.id THEN l.total - f.total END,
         CASE WHEN public.is_stay_lead() AND l.total IS NOT NULL THEN
           CASE WHEN l.total <= a.wemwbs_low_max THEN 'low' WHEN l.total >= a.wemwbs_high_min THEN 'high' ELSE 'middle' END END,
         public.wemwbs_due(p.id)
  FROM public.teams t
  JOIN public.player_teams pt ON pt."teamId" = t.id
  JOIN public.players p ON p.id = pt."playerId"
  CROSS JOIN a
  LEFT JOIN public.stay_get_started g ON g.player_id = p.id
  LEFT JOIN LATERAL (SELECT c.id, c.total FROM public.wemwbs_checks c WHERE c.player_id = p.id
                     ORDER BY c.taken_on, c.created_at LIMIT 1) f ON true
  LEFT JOIN LATERAL (SELECT c.id, c.total FROM public.wemwbs_checks c WHERE c.player_id = p.id
                     ORDER BY c.taken_on DESC, c.created_at DESC LIMIT 1) l ON true
  WHERE t.is_stay AND public.is_staff()
  ORDER BY t.name, 2
$$;
REVOKE ALL ON FUNCTION public.stay_players() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stay_players() TO authenticated;

-- Group figures anyone on staff may see (no names): players, done, average first/latest, share up 3+.
CREATE OR REPLACE FUNCTION public.stay_wemwbs_summary()
RETURNS TABLE (players integer, with_check integer, with_two integer, avg_first numeric, avg_latest numeric,
               up_3_plus integer, low_now integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH a AS (SELECT * FROM public.app_settings LIMIT 1),
  sp AS (SELECT DISTINCT pt."playerId" AS id FROM public.player_teams pt JOIN public.teams t ON t.id = pt."teamId" WHERE t.is_stay),
  fl AS (
    SELECT sp.id,
           (SELECT c.total FROM public.wemwbs_checks c WHERE c.player_id = sp.id ORDER BY c.taken_on, c.created_at LIMIT 1) AS first,
           (SELECT c.total FROM public.wemwbs_checks c WHERE c.player_id = sp.id ORDER BY c.taken_on DESC, c.created_at DESC LIMIT 1) AS latest,
           (SELECT count(*) FROM public.wemwbs_checks c WHERE c.player_id = sp.id) AS n
    FROM sp
  )
  SELECT count(*)::int, count(*) FILTER (WHERE n > 0)::int, count(*) FILTER (WHERE n > 1)::int,
         round(avg(first), 1), round(avg(latest) FILTER (WHERE n > 1), 1),
         count(*) FILTER (WHERE n > 1 AND latest - first >= 3)::int,
         count(*) FILTER (WHERE latest <= (SELECT wemwbs_low_max FROM a))::int
  FROM fl
  WHERE public.is_staff()
$$;
REVOKE ALL ON FUNCTION public.stay_wemwbs_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stay_wemwbs_summary() TO authenticated;

-- 5. Follow-up text for the new alert kind (044 push) ---------------------------------------------------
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
  IF to_regprocedure('public.queue_push(uuid,text,text,text,text,text)') IS NULL THEN RETURN NEW; END IF;
  SELECT COALESCE(NULLIF(btrim(p."preferredName"), ''), p."firstName") || ' ' || p."lastName" INTO v_name
  FROM public.players p WHERE p.id = NEW.player_id;
  PERFORM public.queue_push(NEW.assigned_to, 'updates', 'Follow-up: ' || v_name,
    CASE WHEN NEW.kind = 'low_wellbeing' THEN v_name || ' said they''re feeling low today.'
         WHEN NEW.kind = 'wemwbs' THEN 'Please check in with ' || v_name || ' quietly after their wellbeing check.'
         ELSE v_name || ' has missed ' || NEW.missed_count || ' sessions in a row.' END,
    '/coach', 'alert:' || NEW.id);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.push_on_player_alert() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.save_stay_settings(uuid, text[], text[], text, text, boolean, integer, integer, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_stay_settings(uuid, text[], text[], text, text, boolean, integer, integer, text, date) TO authenticated;
