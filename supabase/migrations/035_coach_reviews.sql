-- 035 Coach reviews (last Phase 1 item): dated reviews with strengths, development focus and a summary.
-- Additive. Old players.strengths / "developmentFocus" / "coachSummary" / "reviewDate" stay and are kept in
-- step with each player's latest review, so the old profile screens still show it.
-- How often a review is due is an admin setting (app_settings.review_every_months, default 6).

-- 1. Admin settings (one row) -------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.app_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  review_every_months integer NOT NULL DEFAULT 6 CHECK (review_every_months BETWEEN 1 AND 24),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.app_settings (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_settings FROM anon, authenticated;
GRANT SELECT, UPDATE ON public.app_settings TO authenticated;
DROP POLICY IF EXISTS "Staff read app settings" ON public.app_settings;
CREATE POLICY "Staff read app settings" ON public.app_settings FOR SELECT TO authenticated
  USING (public.is_staff());
DROP POLICY IF EXISTS "Admins change app settings" ON public.app_settings;
CREATE POLICY "Admins change app settings" ON public.app_settings FOR UPDATE TO authenticated
  USING (public.has_staff_role(ARRAY['admin'])) WITH CHECK (public.has_staff_role(ARRAY['admin']));

-- 2. Reviews ------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.player_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  review_date date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Singapore')::date,
  strengths text,
  development_focus text,
  summary text,
  reviewed_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (COALESCE(btrim(strengths), '') <> '' OR COALESCE(btrim(development_focus), '') <> ''
         OR COALESCE(btrim(summary), '') <> '')
);
CREATE INDEX IF NOT EXISTS player_reviews_player ON public.player_reviews (player_id, review_date DESC);

ALTER TABLE public.player_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.player_reviews FROM anon, authenticated;
GRANT SELECT ON public.player_reviews TO authenticated;
DROP POLICY IF EXISTS "Staff read reviews" ON public.player_reviews;
CREATE POLICY "Staff read reviews" ON public.player_reviews FOR SELECT TO authenticated
  USING (public.is_staff());

-- 3. Keep the old player columns showing the latest review ---------------------------------------
CREATE OR REPLACE FUNCTION public.mirror_latest_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_player uuid := COALESCE(NEW.player_id, OLD.player_id);
  r public.player_reviews%ROWTYPE;
BEGIN
  SELECT * INTO r FROM public.player_reviews WHERE player_id = v_player
  ORDER BY review_date DESC, created_at DESC LIMIT 1;
  IF FOUND THEN
    UPDATE public.players
    SET strengths = r.strengths, "developmentFocus" = r.development_focus, "coachSummary" = r.summary,
        "reviewDate" = r.review_date
    WHERE id = v_player;
  ELSE
    UPDATE public.players SET "reviewDate" = NULL WHERE id = v_player;
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.mirror_latest_review() FROM PUBLIC, anon, authenticated;

-- Keep the 5 summaries already written, as reviews dated when the player was last updated.
INSERT INTO public.player_reviews (player_id, review_date, summary)
SELECT p.id, p."updatedAt"::date, p."coachSummary"
FROM public.players p
WHERE COALESCE(btrim(p."coachSummary"), '') <> ''
  AND NOT EXISTS (SELECT 1 FROM public.player_reviews r WHERE r.player_id = p.id);

DROP TRIGGER IF EXISTS player_reviews_mirror ON public.player_reviews;
CREATE TRIGGER player_reviews_mirror AFTER INSERT OR UPDATE OR DELETE ON public.player_reviews
  FOR EACH ROW EXECUTE FUNCTION public.mirror_latest_review();

-- 4. Who may write a review: admins and staff for anyone; coaches for players on their own teams --
CREATE OR REPLACE FUNCTION public.can_review_player(p_player_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_staff_role(ARRAY['admin', 'staff'])
      OR (public.has_staff_role(ARRAY['coach']) AND EXISTS (
            SELECT 1 FROM public.player_teams pt JOIN public.teams t ON t.id = pt."teamId"
            WHERE pt."playerId" = p_player_id
              AND (t."mainCoachId" = auth.uid() OR auth.uid() = ANY (COALESCE(t."coachIds", '{}'))
                   OR auth.uid() = ANY (COALESCE(t."staffIds", '{}')))))
$$;
REVOKE ALL ON FUNCTION public.can_review_player(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_review_player(uuid) TO authenticated;

-- Add (p_review_id NULL) or change a review. Only its writer or an admin can change one.
CREATE OR REPLACE FUNCTION public.save_player_review(p_player_id uuid, p_strengths text, p_development_focus text,
                                                     p_summary text, p_review_date date DEFAULT NULL,
                                                     p_review_id uuid DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_today date := (now() AT TIME ZONE 'Asia/Singapore')::date;
  v_date date := COALESCE(p_review_date, (now() AT TIME ZONE 'Asia/Singapore')::date);
BEGIN
  IF NOT public.can_review_player(p_player_id) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(btrim(p_strengths), '') = '' AND COALESCE(btrim(p_development_focus), '') = ''
     AND COALESCE(btrim(p_summary), '') = '' THEN
    RAISE EXCEPTION 'write at least one part of the review' USING ERRCODE = '22023';
  END IF;
  IF v_date > v_today OR v_date < v_today - 366 THEN
    RAISE EXCEPTION 'review date must be in the last year' USING ERRCODE = '22023';
  END IF;
  IF length(COALESCE(p_strengths, '') || COALESCE(p_development_focus, '') || COALESCE(p_summary, '')) > 6000 THEN
    RAISE EXCEPTION 'review is too long' USING ERRCODE = '22023';
  END IF;

  IF p_review_id IS NULL THEN
    INSERT INTO public.player_reviews (player_id, review_date, strengths, development_focus, summary, reviewed_by)
    VALUES (p_player_id, v_date, NULLIF(btrim(p_strengths), ''), NULLIF(btrim(p_development_focus), ''),
            NULLIF(btrim(p_summary), ''), auth.uid())
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.player_reviews
    SET review_date = v_date, strengths = NULLIF(btrim(p_strengths), ''),
        development_focus = NULLIF(btrim(p_development_focus), ''), summary = NULLIF(btrim(p_summary), ''),
        updated_at = now()
    WHERE id = p_review_id AND player_id = p_player_id
      AND (reviewed_by = auth.uid() OR public.has_staff_role(ARRAY['admin']))
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN
      RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.save_player_review(uuid, text, text, text, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_player_review(uuid, text, text, text, date, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_player_review(p_review_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.player_reviews
  WHERE id = p_review_id AND (reviewed_by = auth.uid() OR public.has_staff_role(ARRAY['admin']));
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.delete_player_review(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_player_review(uuid) TO authenticated;

-- 5. Review list for staff: every player on a team, latest review, and whether one is due ---------
CREATE OR REPLACE FUNCTION public.review_status()
RETURNS TABLE (player_id uuid, first_name text, last_name text, team_id uuid, team_name text, my_team boolean,
               last_review date, reviews integer, due boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH s AS (SELECT review_every_months AS m FROM public.app_settings LIMIT 1),
  last AS (
    SELECT r.player_id, max(r.review_date) AS last_review, count(*)::integer AS reviews
    FROM public.player_reviews r GROUP BY r.player_id
  )
  SELECT p.id, p."firstName", p."lastName", t.id, t.name,
         (t."mainCoachId" = auth.uid() OR auth.uid() = ANY (COALESCE(t."coachIds", '{}'))
          OR auth.uid() = ANY (COALESCE(t."staffIds", '{}')) OR auth.uid() = ANY (COALESCE(t."volunteerIds", '{}'))),
         l.last_review, COALESCE(l.reviews, 0),
         l.last_review IS NULL
           OR l.last_review <= ((now() AT TIME ZONE 'Asia/Singapore')::date
                                - make_interval(months => COALESCE((SELECT m FROM s), 6)))::date
  FROM public.player_teams pt
  JOIN public.players p ON p.id = pt."playerId"
  JOIN public.teams t ON t.id = pt."teamId"
  LEFT JOIN last l ON l.player_id = p.id
  WHERE public.is_staff()
$$;
REVOKE ALL ON FUNCTION public.review_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_status() TO authenticated;

-- 6. One player's reviews with the writer's name (staff can't read other users' rows directly) ----
CREATE OR REPLACE FUNCTION public.player_review_history(p_player_id uuid)
RETURNS TABLE (id uuid, review_date date, strengths text, development_focus text, summary text,
               reviewed_by uuid, reviewer_name text, can_change boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.id, r.review_date, r.strengths, r.development_focus, r.summary, r.reviewed_by, u.name,
         (r.reviewed_by = auth.uid() OR public.has_staff_role(ARRAY['admin']))
  FROM public.player_reviews r
  LEFT JOIN public.users u ON u.id = r.reviewed_by
  WHERE r.player_id = p_player_id AND public.is_staff()
  ORDER BY r.review_date DESC, r.created_at DESC
$$;
REVOKE ALL ON FUNCTION public.player_review_history(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.player_review_history(uuid) TO authenticated;
