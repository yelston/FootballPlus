-- 040 Pre/post surveys (Phase 2). Additive.
-- Elston, 20 Dec: admins build surveys in the app. Brief: pre/post surveys go to the parent for
-- under-13s and to the player for 13 and over. Answers stay in the app for reports.
-- * surveys: title, intro, kind (pre/post/other), team (NULL = whole club), dates, status draft/open/closed.
-- * survey_questions: 1-5 scale, yes/no, or short text. Locked once anyone has answered.
-- * survey_responses + survey_answers: one response per child per survey.
-- * Who answers: the child's age today (Singapore). Under 13 = a parent; 13+ = the player. Same family login.
-- * Results: admins only, as totals; text answers are listed without names.

-- 1. Tables -------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.surveys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 100),
  intro text CHECK (length(intro) <= 800),
  kind text NOT NULL DEFAULT 'other' CHECK (kind IN ('pre', 'post', 'other')),
  team_id uuid REFERENCES public.teams(id) ON DELETE CASCADE,   -- NULL = whole club
  opens_on date,
  closes_on date,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'open', 'closed')),
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (closes_on IS NULL OR opens_on IS NULL OR closes_on >= opens_on)
);

CREATE TABLE IF NOT EXISTS public.survey_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  survey_id uuid NOT NULL REFERENCES public.surveys(id) ON DELETE CASCADE,
  position integer NOT NULL,
  prompt text NOT NULL CHECK (length(btrim(prompt)) BETWEEN 1 AND 300),
  qtype text NOT NULL CHECK (qtype IN ('scale', 'yesno', 'text')),
  required boolean NOT NULL DEFAULT true,
  UNIQUE (survey_id, position)
);

CREATE TABLE IF NOT EXISTS public.survey_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  survey_id uuid NOT NULL REFERENCES public.surveys(id) ON DELETE CASCADE,
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  answered_as text NOT NULL CHECK (answered_as IN ('parent', 'player')),
  answered_by uuid,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (survey_id, player_id)
);

CREATE TABLE IF NOT EXISTS public.survey_answers (
  response_id uuid NOT NULL REFERENCES public.survey_responses(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES public.survey_questions(id) ON DELETE CASCADE,
  scale_value smallint CHECK (scale_value BETWEEN 1 AND 5),
  yes_no boolean,
  text_value text CHECK (length(text_value) <= 1000),
  PRIMARY KEY (response_id, question_id)
);

ALTER TABLE public.surveys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.survey_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.survey_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.survey_answers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.surveys, public.survey_questions, public.survey_responses, public.survey_answers FROM anon, authenticated;
GRANT SELECT ON public.surveys, public.survey_questions TO authenticated;
DROP POLICY IF EXISTS "Admins read surveys" ON public.surveys;
CREATE POLICY "Admins read surveys" ON public.surveys FOR SELECT TO authenticated USING (public.has_staff_role(ARRAY['admin']));
DROP POLICY IF EXISTS "Admins read survey questions" ON public.survey_questions;
CREATE POLICY "Admins read survey questions" ON public.survey_questions FOR SELECT TO authenticated USING (public.has_staff_role(ARRAY['admin']));
-- Responses and answers: no table access at all. Families answer through submit_survey; admins see totals.

-- 2. Helpers ------------------------------------------------------------------------------------
-- Age today in Singapore.
CREATE OR REPLACE FUNCTION public.player_age(p_player_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT date_part('year', age((now() AT TIME ZONE 'Asia/Singapore')::date, p.dob))::integer
  FROM public.players p WHERE p.id = p_player_id
$$;
REVOKE ALL ON FUNCTION public.player_age(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.player_age(uuid) TO authenticated;

-- A survey is open for a child when it's open, inside its dates, and for the club or one of their teams.
CREATE OR REPLACE FUNCTION public.survey_open_for(p_survey_id uuid, p_player_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.surveys s
    WHERE s.id = p_survey_id AND s.status = 'open'
      AND (s.opens_on IS NULL OR s.opens_on <= (now() AT TIME ZONE 'Asia/Singapore')::date)
      AND (s.closes_on IS NULL OR s.closes_on >= (now() AT TIME ZONE 'Asia/Singapore')::date)
      AND (s.team_id IS NULL OR EXISTS (SELECT 1 FROM public.player_teams pt
                                        WHERE pt."playerId" = p_player_id AND pt."teamId" = s.team_id)))
$$;
REVOKE ALL ON FUNCTION public.survey_open_for(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.survey_open_for(uuid, uuid) TO authenticated;

-- 3. Building surveys (admins) ------------------------------------------------------------------
-- p_questions: [{"prompt": "...", "qtype": "scale|yesno|text", "required": true}, ...] in order.
-- Questions can only change while nobody has answered.
CREATE OR REPLACE FUNCTION public.save_survey(p_title text, p_intro text, p_kind text, p_team_id uuid,
                                             p_opens_on date, p_closes_on date, p_questions jsonb,
                                             p_survey_id uuid DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid := p_survey_id;
  v_q jsonb;
  v_pos integer := 0;
  v_answered boolean;
BEGIN
  IF NOT public.has_staff_role(ARRAY['admin']) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF p_questions IS NULL OR jsonb_typeof(p_questions) <> 'array' OR jsonb_array_length(p_questions) = 0 THEN
    RAISE EXCEPTION 'add at least one question' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_questions) > 40 THEN
    RAISE EXCEPTION 'too many questions' USING ERRCODE = '22023';
  END IF;

  IF v_id IS NULL THEN
    INSERT INTO public.surveys (title, intro, kind, team_id, opens_on, closes_on, created_by)
    VALUES (btrim(p_title), NULLIF(btrim(p_intro), ''), COALESCE(p_kind, 'other'), p_team_id, p_opens_on, p_closes_on, auth.uid())
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.surveys
    SET title = btrim(p_title), intro = NULLIF(btrim(p_intro), ''), kind = COALESCE(p_kind, 'other'),
        team_id = p_team_id, opens_on = p_opens_on, closes_on = p_closes_on, updated_at = now()
    WHERE id = v_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'no such survey' USING ERRCODE = '22023';
    END IF;
  END IF;

  SELECT EXISTS (SELECT 1 FROM public.survey_responses WHERE survey_id = v_id) INTO v_answered;
  IF v_answered THEN
    -- Keep the questions as they are; only wording fixes would be safe and we don't guess.
    IF (SELECT count(*) FROM public.survey_questions WHERE survey_id = v_id) <> jsonb_array_length(p_questions)
       OR EXISTS (
         SELECT 1 FROM jsonb_array_elements(p_questions) WITH ORDINALITY q(v, n)
         LEFT JOIN public.survey_questions sq ON sq.survey_id = v_id AND sq.position = q.n
         WHERE sq.id IS NULL OR sq.prompt <> btrim(q.v->>'prompt') OR sq.qtype <> q.v->>'qtype'
            OR sq.required <> COALESCE((q.v->>'required')::boolean, true)) THEN
      RAISE EXCEPTION 'questions are locked once families have answered' USING ERRCODE = '22023';
    END IF;
    RETURN v_id;
  END IF;

  DELETE FROM public.survey_questions WHERE survey_id = v_id;
  FOR v_q IN SELECT value FROM jsonb_array_elements(p_questions) LOOP
    v_pos := v_pos + 1;
    INSERT INTO public.survey_questions (survey_id, position, prompt, qtype, required)
    VALUES (v_id, v_pos, btrim(v_q->>'prompt'), v_q->>'qtype', COALESCE((v_q->>'required')::boolean, true));
  END LOOP;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.save_survey(text, text, text, uuid, date, date, jsonb, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_survey(text, text, text, uuid, date, date, jsonb, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_survey_status(p_survey_id uuid, p_status text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_staff_role(ARRAY['admin']) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF p_status NOT IN ('draft', 'open', 'closed') THEN
    RAISE EXCEPTION 'unknown status' USING ERRCODE = '22023';
  END IF;
  IF p_status = 'draft' AND EXISTS (SELECT 1 FROM public.survey_responses WHERE survey_id = p_survey_id) THEN
    RAISE EXCEPTION 'already answered' USING ERRCODE = '22023';
  END IF;
  UPDATE public.surveys SET status = p_status, updated_at = now() WHERE id = p_survey_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such survey' USING ERRCODE = '22023';
  END IF;
  RETURN p_status;
END;
$$;
REVOKE ALL ON FUNCTION public.set_survey_status(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_survey_status(uuid, text) TO authenticated;

-- 4. Families -----------------------------------------------------------------------------------
-- Open surveys for my confirmed children, with who should answer and whether it's done.
CREATE OR REPLACE FUNCTION public.family_surveys()
RETURNS TABLE (survey_id uuid, title text, intro text, closes_on date, player_id uuid, first_name text,
               preferred_name text, answer_as text, answered boolean, question_count integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.id, s.title, s.intro, s.closes_on, p.id, p."firstName", p."preferredName",
         CASE WHEN public.player_age(p.id) >= 13 THEN 'player' ELSE 'parent' END,
         EXISTS (SELECT 1 FROM public.survey_responses r WHERE r.survey_id = s.id AND r.player_id = p.id),
         (SELECT count(*) FROM public.survey_questions q WHERE q.survey_id = s.id)::integer
  FROM public.family_links fl
  JOIN public.players p ON p.id = fl.player_id
  CROSS JOIN public.surveys s
  WHERE fl.family_user_id = auth.uid() AND fl.status = 'confirmed'
    AND public.survey_open_for(s.id, p.id)
  ORDER BY s.closes_on NULLS LAST, s.created_at, p."firstName"
$$;
REVOKE ALL ON FUNCTION public.family_surveys() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.family_surveys() TO authenticated;

-- The questions of one survey, for a family answering about their child (or an admin previewing).
CREATE OR REPLACE FUNCTION public.survey_questions_for(p_survey_id uuid, p_player_id uuid DEFAULT NULL)
RETURNS TABLE (id uuid, pos integer, prompt text, qtype text, required boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT q.id, q.position, q.prompt, q.qtype, q.required
  FROM public.survey_questions q
  WHERE q.survey_id = p_survey_id
    AND (public.has_staff_role(ARRAY['admin'])
         OR (p_player_id IS NOT NULL AND public.is_family_of(p_player_id) AND public.survey_open_for(p_survey_id, p_player_id)))
  ORDER BY q.position
$$;
REVOKE ALL ON FUNCTION public.survey_questions_for(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.survey_questions_for(uuid, uuid) TO authenticated;

-- Send the answers. p_answers: {"<question id>": 4 | true | "text", ...}. Once per child per survey.
CREATE OR REPLACE FUNCTION public.submit_survey(p_survey_id uuid, p_player_id uuid, p_answers jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_resp uuid;
  q record;
  v jsonb;
BEGIN
  IF NOT public.is_family_of(p_player_id) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF NOT public.survey_open_for(p_survey_id, p_player_id) THEN
    RAISE EXCEPTION 'this survey isn''t open' USING ERRCODE = '22023';
  END IF;
  IF p_answers IS NULL OR jsonb_typeof(p_answers) <> 'object' THEN
    RAISE EXCEPTION 'no answers' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.survey_responses (survey_id, player_id, answered_as, answered_by)
  VALUES (p_survey_id, p_player_id,
          CASE WHEN public.player_age(p_player_id) >= 13 THEN 'player' ELSE 'parent' END, auth.uid())
  ON CONFLICT (survey_id, player_id) DO NOTHING
  RETURNING id INTO v_resp;
  IF v_resp IS NULL THEN
    RAISE EXCEPTION 'already answered' USING ERRCODE = '23505';
  END IF;

  FOR q IN SELECT * FROM public.survey_questions WHERE survey_id = p_survey_id ORDER BY position LOOP
    v := p_answers -> q.id::text;
    IF v IS NULL OR v = 'null'::jsonb OR (q.qtype = 'text' AND btrim(v #>> '{}') = '') THEN
      IF q.required THEN
        RAISE EXCEPTION 'please answer: %', q.prompt USING ERRCODE = '22023';
      END IF;
      CONTINUE;
    END IF;
    IF q.qtype = 'scale' THEN
      IF jsonb_typeof(v) <> 'number' OR (v #>> '{}')::numeric NOT IN (1, 2, 3, 4, 5) THEN
        RAISE EXCEPTION 'pick 1 to 5 for: %', q.prompt USING ERRCODE = '22023';
      END IF;
      INSERT INTO public.survey_answers (response_id, question_id, scale_value) VALUES (v_resp, q.id, (v #>> '{}')::smallint);
    ELSIF q.qtype = 'yesno' THEN
      IF jsonb_typeof(v) <> 'boolean' THEN
        RAISE EXCEPTION 'pick yes or no for: %', q.prompt USING ERRCODE = '22023';
      END IF;
      INSERT INTO public.survey_answers (response_id, question_id, yes_no) VALUES (v_resp, q.id, (v #>> '{}')::boolean);
    ELSE
      INSERT INTO public.survey_answers (response_id, question_id, text_value) VALUES (v_resp, q.id, left(btrim(v #>> '{}'), 1000));
    END IF;
  END LOOP;
  RETURN v_resp;
END;
$$;
REVOKE ALL ON FUNCTION public.submit_survey(uuid, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_survey(uuid, uuid, jsonb) TO authenticated;

-- 5. Results (admins) ---------------------------------------------------------------------------
-- Every survey with how many answered and how many children it reaches.
CREATE OR REPLACE FUNCTION public.surveys_overview()
RETURNS TABLE (id uuid, title text, intro text, kind text, team_id uuid, team_name text, opens_on date, closes_on date,
               status text, question_count integer, responses integer, reach integer, created_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.id, s.title, s.intro, s.kind, s.team_id, t.name, s.opens_on, s.closes_on, s.status,
         (SELECT count(*) FROM public.survey_questions q WHERE q.survey_id = s.id)::integer,
         (SELECT count(*) FROM public.survey_responses r WHERE r.survey_id = s.id)::integer,
         (SELECT count(DISTINCT fl.player_id) FROM public.family_links fl
          WHERE fl.status = 'confirmed'
            AND (s.team_id IS NULL OR EXISTS (SELECT 1 FROM public.player_teams pt
                                              WHERE pt."playerId" = fl.player_id AND pt."teamId" = s.team_id)))::integer,
         s.created_at
  FROM public.surveys s
  LEFT JOIN public.teams t ON t.id = s.team_id
  WHERE public.has_staff_role(ARRAY['admin'])
  ORDER BY (s.status = 'open') DESC, s.created_at DESC
$$;
REVOKE ALL ON FUNCTION public.surveys_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.surveys_overview() TO authenticated;

-- Totals per question. Text answers without names, newest first.
CREATE OR REPLACE FUNCTION public.survey_results(p_survey_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE WHEN public.has_staff_role(ARRAY['admin']) THEN jsonb_build_object(
    'responses', (SELECT count(*) FROM public.survey_responses WHERE survey_id = p_survey_id),
    'by_parent', (SELECT count(*) FROM public.survey_responses WHERE survey_id = p_survey_id AND answered_as = 'parent'),
    'by_player', (SELECT count(*) FROM public.survey_responses WHERE survey_id = p_survey_id AND answered_as = 'player'),
    'questions', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', q.id, 'position', q.position, 'prompt', q.prompt, 'qtype', q.qtype,
        'answered', (SELECT count(*) FROM public.survey_answers a WHERE a.question_id = q.id),
        'average', (SELECT round(avg(a.scale_value), 2) FROM public.survey_answers a WHERE a.question_id = q.id),
        'counts', CASE WHEN q.qtype = 'scale' THEN (
                    SELECT jsonb_agg((SELECT count(*) FROM public.survey_answers a
                                      WHERE a.question_id = q.id AND a.scale_value = n) ORDER BY n)
                    FROM generate_series(1, 5) n) END,
        'yes', (SELECT count(*) FROM public.survey_answers a WHERE a.question_id = q.id AND a.yes_no),
        'no', (SELECT count(*) FROM public.survey_answers a WHERE a.question_id = q.id AND NOT a.yes_no),
        'texts', CASE WHEN q.qtype = 'text' THEN COALESCE((
                   SELECT jsonb_agg(x.text_value) FROM (
                     SELECT a.text_value FROM public.survey_answers a JOIN public.survey_responses r ON r.id = a.response_id
                     WHERE a.question_id = q.id AND a.text_value IS NOT NULL
                     ORDER BY r.submitted_at DESC LIMIT 200) x), '[]'::jsonb) END
      ) ORDER BY q.position)
      FROM public.survey_questions q WHERE q.survey_id = p_survey_id), '[]'::jsonb))
  END
$$;
REVOKE ALL ON FUNCTION public.survey_results(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.survey_results(uuid) TO authenticated;
