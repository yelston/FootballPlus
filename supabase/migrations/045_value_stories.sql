-- 045 Education: short value stories (Phase 3). Additive.
-- Admins write short stories, each tagged with one of FP's values, and publish them. Families read
-- them with their child. A story can end with one quick question: the right answer earns points
-- (rule 'story', admin-editable on the Points page; switch the rule off for no points). A story
-- without a question earns its points for "We read it".

INSERT INTO public.point_rules (key, label, points, kind, sort_order)
VALUES ('story', 'Value story', 5, 'auto', 10)
ON CONFLICT (key) DO NOTHING;

-- 1. Tables ---------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.value_stories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 100),
  value_tag text CHECK (length(btrim(value_tag)) BETWEEN 1 AND 40),
  body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 4000),
  image_url text CHECK (image_url IS NULL OR (image_url ~ '^https://' AND length(image_url) <= 400)),
  video_url text CHECK (video_url IS NULL OR (video_url ~ '^https://' AND length(video_url) <= 400)),
  talk_about text CHECK (length(talk_about) <= 300),        -- a prompt for families to chat about
  question text CHECK (length(btrim(question)) BETWEEN 1 AND 200),
  choices text[] CHECK (choices IS NULL OR array_length(choices, 1) BETWEEN 2 AND 4),
  correct_index integer,                                     -- 0-based into choices
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  published_at timestamptz,
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((question IS NULL AND choices IS NULL AND correct_index IS NULL)
      OR (question IS NOT NULL AND choices IS NOT NULL AND correct_index >= 0
          AND correct_index < array_length(choices, 1)))
);
CREATE INDEX IF NOT EXISTS value_stories_published ON public.value_stories (status, published_at DESC);

CREATE TABLE IF NOT EXISTS public.story_reads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id uuid NOT NULL REFERENCES public.value_stories(id) ON DELETE CASCADE,
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  read_at timestamptz NOT NULL DEFAULT now(),
  tries integer NOT NULL DEFAULT 0,
  answered_at timestamptz,                                   -- when they got the question right
  UNIQUE (story_id, player_id)
);
CREATE INDEX IF NOT EXISTS story_reads_player ON public.story_reads (player_id);

ALTER TABLE public.value_stories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.story_reads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.value_stories, public.story_reads FROM anon, authenticated;
-- Staff may read stories (answers included) and who read them; families go through the functions.
GRANT SELECT ON public.value_stories, public.story_reads TO authenticated;
DROP POLICY IF EXISTS "Staff read stories" ON public.value_stories;
CREATE POLICY "Staff read stories" ON public.value_stories FOR SELECT TO authenticated USING (public.is_staff());
DROP POLICY IF EXISTS "Staff read story reads" ON public.story_reads;
CREATE POLICY "Staff read story reads" ON public.story_reads FOR SELECT TO authenticated USING (public.is_staff());

-- 2. Admin: write and publish -----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_story(p_id uuid, p_title text, p_value_tag text, p_body text,
                                             p_image_url text, p_video_url text, p_talk_about text,
                                             p_question text, p_choices text[], p_correct_index integer)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_choices text[];
  v_q text := NULLIF(btrim(p_question), '');
BEGIN
  IF NOT public.has_staff_role(ARRAY['admin']) THEN RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501'; END IF;
  SELECT array_agg(btrim(c) ORDER BY n) INTO v_choices
  FROM unnest(p_choices) WITH ORDINALITY AS t(c, n) WHERE NULLIF(btrim(c), '') IS NOT NULL;
  IF v_q IS NULL THEN
    v_choices := NULL;
  ELSIF v_choices IS NULL OR array_length(v_choices, 1) < 2 THEN
    RAISE EXCEPTION 'add at least 2 answers' USING ERRCODE = '22023';
  END IF;
  -- The question can't change once someone has answered it.
  IF p_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.story_reads WHERE story_id = p_id AND answered_at IS NOT NULL)
     AND EXISTS (SELECT 1 FROM public.value_stories s WHERE s.id = p_id AND (s.question IS DISTINCT FROM v_q
                 OR s.choices IS DISTINCT FROM v_choices OR s.correct_index IS DISTINCT FROM p_correct_index)) THEN
    RAISE EXCEPTION 'question already answered' USING ERRCODE = '22023';
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.value_stories (title, value_tag, body, image_url, video_url, talk_about, question, choices,
                                      correct_index, created_by)
    VALUES (btrim(p_title), NULLIF(btrim(p_value_tag), ''), btrim(p_body), NULLIF(btrim(p_image_url), ''),
            NULLIF(btrim(p_video_url), ''), NULLIF(btrim(p_talk_about), ''), v_q, v_choices,
            CASE WHEN v_q IS NULL THEN NULL ELSE p_correct_index END, auth.uid())
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.value_stories
    SET title = btrim(p_title), value_tag = NULLIF(btrim(p_value_tag), ''), body = btrim(p_body),
        image_url = NULLIF(btrim(p_image_url), ''), video_url = NULLIF(btrim(p_video_url), ''),
        talk_about = NULLIF(btrim(p_talk_about), ''), question = v_q, choices = v_choices,
        correct_index = CASE WHEN v_q IS NULL THEN NULL ELSE p_correct_index END, updated_at = now()
    WHERE id = p_id
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'story not found' USING ERRCODE = 'P0002'; END IF;
  END IF;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.save_story(uuid, text, text, text, text, text, text, text, text[], integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_story(uuid, text, text, text, text, text, text, text, text[], integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_story_status(p_id uuid, p_status text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_staff_role(ARRAY['admin']) THEN RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501'; END IF;
  IF p_status NOT IN ('draft', 'published', 'archived') THEN RAISE EXCEPTION 'unknown status' USING ERRCODE = '22023'; END IF;
  UPDATE public.value_stories
  SET status = p_status, updated_at = now(),
      published_at = CASE WHEN p_status = 'published' THEN COALESCE(published_at, now()) ELSE published_at END
  WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'story not found' USING ERRCODE = 'P0002'; END IF;
  RETURN p_status;
END;
$$;
REVOKE ALL ON FUNCTION public.set_story_status(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_story_status(uuid, text) TO authenticated;

-- Staff list: each story with how many players read it and got the question right.
CREATE OR REPLACE FUNCTION public.stories_overview()
RETURNS TABLE (id uuid, title text, value_tag text, status text, published_at timestamptz, has_question boolean,
               readers integer, answered integer, updated_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.id, s.title, s.value_tag, s.status, s.published_at, s.question IS NOT NULL,
         (SELECT count(*)::int FROM public.story_reads r WHERE r.story_id = s.id),
         (SELECT count(*)::int FROM public.story_reads r WHERE r.story_id = s.id AND r.answered_at IS NOT NULL),
         s.updated_at
  FROM public.value_stories s
  WHERE public.is_staff()
  ORDER BY (s.status = 'archived'), COALESCE(s.published_at, s.created_at) DESC
$$;
REVOKE ALL ON FUNCTION public.stories_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stories_overview() TO authenticated;

-- 3. Families -------------------------------------------------------------------------------------
-- Published stories with, for each confirmed child, whether they have read it and earned its points.
CREATE OR REPLACE FUNCTION public.family_stories()
RETURNS TABLE (story_id uuid, title text, value_tag text, image_url text, published_at timestamptz,
               has_question boolean, player_id uuid, first_name text, preferred_name text, read boolean, done boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.id, s.title, s.value_tag, s.image_url, s.published_at, s.question IS NOT NULL,
         p.id, p."firstName", p."preferredName", r.id IS NOT NULL,
         r.id IS NOT NULL AND (s.question IS NULL OR r.answered_at IS NOT NULL)
  FROM public.value_stories s
  CROSS JOIN (SELECT DISTINCT fl.player_id FROM public.family_links fl
              WHERE fl.family_user_id = auth.uid() AND fl.status = 'confirmed' AND fl.player_id IS NOT NULL) k
  JOIN public.players p ON p.id = k.player_id
  LEFT JOIN public.story_reads r ON r.story_id = s.id AND r.player_id = p.id
  WHERE s.status = 'published'
  ORDER BY s.published_at DESC, p."firstName"
$$;
REVOKE ALL ON FUNCTION public.family_stories() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.family_stories() TO authenticated;

-- One story to read (never the right answer). Staff may preview drafts.
CREATE OR REPLACE FUNCTION public.story_to_read(p_story_id uuid)
RETURNS TABLE (id uuid, title text, value_tag text, body text, image_url text, video_url text, talk_about text,
               question text, choices text[], points integer, status text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.id, s.title, s.value_tag, s.body, s.image_url, s.video_url, s.talk_about, s.question, s.choices,
         (SELECT CASE WHEN r.active THEN r.points ELSE 0 END FROM public.point_rules r WHERE r.key = 'story'),
         s.status
  FROM public.value_stories s
  WHERE s.id = p_story_id
    AND (public.is_staff()
         OR (s.status = 'published' AND EXISTS (SELECT 1 FROM public.family_links fl
                                                WHERE fl.family_user_id = auth.uid() AND fl.status = 'confirmed')))
$$;
REVOKE ALL ON FUNCTION public.story_to_read(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.story_to_read(uuid) TO authenticated;

-- "We read it" (p_choice NULL) or an answer to the question. Returns read | correct | wrong, and points given.
CREATE OR REPLACE FUNCTION public.read_story(p_story_id uuid, p_player_id uuid, p_choice integer DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  s record;
  v_pts integer := 0;
  v_done boolean := false;
  v_result text := 'read';
  v_today date := (now() AT TIME ZONE 'Asia/Singapore')::date;
BEGIN
  IF NOT public.is_family_of(p_player_id) THEN RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501'; END IF;
  SELECT * INTO s FROM public.value_stories WHERE id = p_story_id AND status = 'published';
  IF NOT FOUND THEN RAISE EXCEPTION 'story not found' USING ERRCODE = 'P0002'; END IF;

  INSERT INTO public.story_reads (story_id, player_id) VALUES (p_story_id, p_player_id)
  ON CONFLICT (story_id, player_id) DO NOTHING;

  IF s.question IS NULL THEN
    v_done := true;
  ELSIF p_choice IS NOT NULL THEN
    UPDATE public.story_reads SET tries = tries + 1 WHERE story_id = p_story_id AND player_id = p_player_id;
    IF p_choice = s.correct_index THEN
      UPDATE public.story_reads SET answered_at = COALESCE(answered_at, now())
      WHERE story_id = p_story_id AND player_id = p_player_id;
      v_done := true;
      v_result := 'correct';
    ELSE
      v_result := 'wrong';
    END IF;
  END IF;

  IF v_done THEN
    SELECT points INTO v_pts FROM public.point_rules WHERE key = 'story' AND active;
    IF COALESCE(v_pts, 0) > 0 THEN
      INSERT INTO public.point_awards (player_id, rule_key, points, note, source_ref, awarded_on)
      VALUES (p_player_id, 'story', v_pts, left(s.title, 200), 'story:' || p_story_id, v_today)
      ON CONFLICT (player_id, rule_key, source_ref) DO NOTHING;
      IF NOT FOUND THEN v_pts := 0; END IF;   -- already had them
    END IF;
  END IF;
  RETURN jsonb_build_object('result', v_result, 'points', COALESCE(v_pts, 0));
END;
$$;
REVOKE ALL ON FUNCTION public.read_story(uuid, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.read_story(uuid, uuid, integer) TO authenticated;

-- 4. Reminder when a story is published (044), one per family login ------------------------------------
CREATE OR REPLACE FUNCTION public.push_on_story_published()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid;
BEGIN
  IF NEW.status <> 'published' OR (TG_OP = 'UPDATE' AND OLD.status = 'published') THEN RETURN NEW; END IF;
  IF to_regprocedure('public.queue_push(uuid,text,text,text,text,text)') IS NULL THEN RETURN NEW; END IF;
  FOR v_uid IN SELECT DISTINCT family_user_id FROM public.family_links WHERE status = 'confirmed' LOOP
    PERFORM public.queue_push(v_uid, 'updates', 'New story: ' || NEW.title,
      COALESCE(NEW.value_tag || '. ', '') || 'Read it together in the app.',
      '/family/stories/' || NEW.id, 'story:' || NEW.id || ':' || v_uid);
  END LOOP;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.push_on_story_published() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS push_on_story_published ON public.value_stories;
CREATE TRIGGER push_on_story_published AFTER INSERT OR UPDATE OF status ON public.value_stories
  FOR EACH ROW EXECUTE FUNCTION public.push_on_story_published();
