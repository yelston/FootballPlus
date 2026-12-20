-- 039 Home skill challenges (Phase 2). Additive.
-- Elston, 20 Dec: no uploads. The player practises at home and marks the challenge done;
-- the coach sees it at the next session and checks it off, which gives the points.
-- * skill_challenges: set by admins (any team or the whole club) or a team's own staff (that team).
-- * challenge_marks: one row per player and challenge: 'done_at_home' (family or staff), then 'checked' (staff).
-- * Checking gives a point award (rule 'skill_challenge', the challenge's own points). Unchecking takes it back.

INSERT INTO public.point_rules (key, label, points, kind, sort_order)
VALUES ('skill_challenge', 'Skill challenge', 15, 'auto', 9)
ON CONFLICT (key) DO NOTHING;

-- 1. Tables -------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.skill_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid REFERENCES public.teams(id) ON DELETE CASCADE,     -- NULL = whole club
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 80),
  how_to text CHECK (length(how_to) <= 600),
  demo_url text CHECK (demo_url IS NULL OR (demo_url ~ '^https://' AND length(demo_url) <= 300)),
  points integer NOT NULL DEFAULT 15 CHECK (points BETWEEN 0 AND 500),
  starts_on date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Singapore')::date,
  ends_on date,
  active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_on IS NULL OR ends_on >= starts_on)
);

CREATE TABLE IF NOT EXISTS public.challenge_marks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  challenge_id uuid NOT NULL REFERENCES public.skill_challenges(id) ON DELETE CASCADE,
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('done_at_home', 'checked')),
  marked_by uuid,
  marked_at timestamptz NOT NULL DEFAULT now(),
  checked_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  checked_at timestamptz,
  UNIQUE (challenge_id, player_id)
);
CREATE INDEX IF NOT EXISTS challenge_marks_player ON public.challenge_marks (player_id);

ALTER TABLE public.skill_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.challenge_marks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.skill_challenges FROM anon, authenticated;
REVOKE ALL ON public.challenge_marks FROM anon, authenticated;
GRANT SELECT ON public.skill_challenges TO authenticated;
GRANT SELECT ON public.challenge_marks TO authenticated;
DROP POLICY IF EXISTS "Staff read challenges" ON public.skill_challenges;
CREATE POLICY "Staff read challenges" ON public.skill_challenges FOR SELECT TO authenticated USING (public.is_staff());
DROP POLICY IF EXISTS "Staff read challenge marks" ON public.challenge_marks;
CREATE POLICY "Staff read challenge marks" ON public.challenge_marks FOR SELECT TO authenticated USING (public.is_staff());
-- Families read through family_challenges(). All writes go through the functions below.

-- 2. Who can do what ----------------------------------------------------------------------------
-- Set or change a challenge: same people as team goals.
CREATE OR REPLACE FUNCTION public.can_set_challenge(p_team_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_staff_role(ARRAY['admin'])
      OR (p_team_id IS NOT NULL AND public.has_staff_role(ARRAY['coach', 'staff', 'volunteer'])
          AND COALESCE(public.is_team_staff(p_team_id), false))
$$;
REVOKE ALL ON FUNCTION public.can_set_challenge(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_set_challenge(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.is_family_of(p_player_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.family_links fl
                 WHERE fl.family_user_id = auth.uid() AND fl.status = 'confirmed' AND fl.player_id = p_player_id)
$$;
REVOKE ALL ON FUNCTION public.is_family_of(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_family_of(uuid) TO authenticated;

-- A challenge is open for a player when it is active, inside its dates, and for the club or one of their teams.
CREATE OR REPLACE FUNCTION public.challenge_open_for(p_challenge_id uuid, p_player_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.skill_challenges c
    WHERE c.id = p_challenge_id AND c.active
      AND c.starts_on <= (now() AT TIME ZONE 'Asia/Singapore')::date
      AND (c.ends_on IS NULL OR c.ends_on >= (now() AT TIME ZONE 'Asia/Singapore')::date)
      AND (c.team_id IS NULL OR EXISTS (SELECT 1 FROM public.player_teams pt
                                        WHERE pt."playerId" = p_player_id AND pt."teamId" = c.team_id)))
$$;
REVOKE ALL ON FUNCTION public.challenge_open_for(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.challenge_open_for(uuid, uuid) TO authenticated;

-- 3. Setting challenges -------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_challenge(p_team_id uuid, p_title text, p_how_to text, p_demo_url text,
                                                 p_points integer, p_starts_on date DEFAULT NULL,
                                                 p_ends_on date DEFAULT NULL, p_active boolean DEFAULT true,
                                                 p_challenge_id uuid DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_old public.skill_challenges%ROWTYPE;
  v_start date := COALESCE(p_starts_on, (now() AT TIME ZONE 'Asia/Singapore')::date);
BEGIN
  IF p_challenge_id IS NOT NULL THEN
    SELECT * INTO v_old FROM public.skill_challenges WHERE id = p_challenge_id;
    IF NOT FOUND OR NOT public.can_set_challenge(v_old.team_id) THEN
      RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF NOT public.can_set_challenge(p_team_id) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF p_challenge_id IS NULL THEN
    INSERT INTO public.skill_challenges (team_id, title, how_to, demo_url, points, starts_on, ends_on, active, created_by)
    VALUES (p_team_id, btrim(p_title), NULLIF(btrim(p_how_to), ''), NULLIF(btrim(p_demo_url), ''), p_points,
            v_start, p_ends_on, COALESCE(p_active, true), auth.uid())
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.skill_challenges
    SET team_id = p_team_id, title = btrim(p_title), how_to = NULLIF(btrim(p_how_to), ''),
        demo_url = NULLIF(btrim(p_demo_url), ''), points = p_points, starts_on = v_start,
        ends_on = p_ends_on, active = COALESCE(p_active, true)
    WHERE id = p_challenge_id
    RETURNING id INTO v_id;
  END IF;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.save_challenge(uuid, text, text, text, integer, date, date, boolean, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_challenge(uuid, text, text, text, integer, date, date, boolean, uuid) TO authenticated;

-- 4. Marking and checking -----------------------------------------------------------------------
-- Family (or staff) says it's done at home, or takes that back. Not after the coach has checked it.
CREATE OR REPLACE FUNCTION public.mark_challenge_done(p_challenge_id uuid, p_player_id uuid, p_done boolean DEFAULT true)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_status text;
BEGIN
  IF NOT (public.is_family_of(p_player_id) OR public.can_give_points(p_player_id)) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  SELECT status INTO v_status FROM public.challenge_marks
  WHERE challenge_id = p_challenge_id AND player_id = p_player_id FOR UPDATE;
  IF v_status = 'checked' THEN
    RAISE EXCEPTION 'already checked by the coach' USING ERRCODE = '22023';
  END IF;
  IF p_done THEN
    IF NOT public.challenge_open_for(p_challenge_id, p_player_id) THEN
      RAISE EXCEPTION 'this challenge isn''t open' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.challenge_marks (challenge_id, player_id, status, marked_by)
    VALUES (p_challenge_id, p_player_id, 'done_at_home', auth.uid())
    ON CONFLICT (challenge_id, player_id) DO NOTHING;
    RETURN 'done_at_home';
  END IF;
  DELETE FROM public.challenge_marks WHERE challenge_id = p_challenge_id AND player_id = p_player_id;
  RETURN 'not_done';
END;
$$;
REVOKE ALL ON FUNCTION public.mark_challenge_done(uuid, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_challenge_done(uuid, uuid, boolean) TO authenticated;

-- Coach saw it: check it off and give the points. Works even if nobody marked it at home first.
-- p_checked = false takes the check and the points back (the home mark stays).
CREATE OR REPLACE FUNCTION public.check_challenge(p_challenge_id uuid, p_player_id uuid, p_checked boolean DEFAULT true)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_c public.skill_challenges%ROWTYPE;
  v_today date := (now() AT TIME ZONE 'Asia/Singapore')::date;
BEGIN
  IF NOT public.can_give_points(p_player_id) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_c FROM public.skill_challenges WHERE id = p_challenge_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such challenge' USING ERRCODE = '22023';
  END IF;
  IF p_checked THEN
    IF NOT (v_c.team_id IS NULL OR EXISTS (SELECT 1 FROM public.player_teams pt
                                           WHERE pt."playerId" = p_player_id AND pt."teamId" = v_c.team_id)) THEN
      RAISE EXCEPTION 'this challenge is for another team' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.challenge_marks (challenge_id, player_id, status, marked_by, checked_by, checked_at)
    VALUES (p_challenge_id, p_player_id, 'checked', auth.uid(), auth.uid(), now())
    ON CONFLICT (challenge_id, player_id) DO UPDATE
      SET status = 'checked', checked_by = auth.uid(), checked_at = now();
    IF v_c.points > 0 AND EXISTS (SELECT 1 FROM public.point_rules WHERE key = 'skill_challenge' AND active) THEN
      INSERT INTO public.point_awards (player_id, rule_key, points, note, source_ref, awarded_by, awarded_on)
      VALUES (p_player_id, 'skill_challenge', v_c.points, left(v_c.title, 200), 'challenge:' || p_challenge_id,
              auth.uid(), v_today)
      ON CONFLICT (player_id, rule_key, source_ref) DO NOTHING;
    END IF;
    RETURN 'checked';
  END IF;
  UPDATE public.challenge_marks SET status = 'done_at_home', checked_by = NULL, checked_at = NULL
  WHERE challenge_id = p_challenge_id AND player_id = p_player_id AND status = 'checked';
  DELETE FROM public.point_awards
  WHERE player_id = p_player_id AND rule_key = 'skill_challenge' AND source_ref = 'challenge:' || p_challenge_id;
  RETURN 'done_at_home';
END;
$$;
REVOKE ALL ON FUNCTION public.check_challenge(uuid, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_challenge(uuid, uuid, boolean) TO authenticated;

-- 5. Reading ------------------------------------------------------------------------------------
-- Family: open challenges for one child, plus ones they finished in the last 30 days.
CREATE OR REPLACE FUNCTION public.family_challenges(p_player_id uuid)
RETURNS TABLE (id uuid, title text, how_to text, demo_url text, points integer, ends_on date, team_name text,
               status text, checked_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.id, c.title, c.how_to, c.demo_url, c.points, c.ends_on, t.name,
         COALESCE(m.status, 'not_done'), m.checked_at
  FROM public.skill_challenges c
  LEFT JOIN public.teams t ON t.id = c.team_id
  LEFT JOIN public.challenge_marks m ON m.challenge_id = c.id AND m.player_id = p_player_id
  WHERE (public.is_family_of(p_player_id) OR public.is_staff())
    AND (c.team_id IS NULL OR EXISTS (SELECT 1 FROM public.player_teams pt
                                      WHERE pt."playerId" = p_player_id AND pt."teamId" = c.team_id))
    AND (public.challenge_open_for(c.id, p_player_id)
         OR (m.status = 'checked' AND m.checked_at >= now() - interval '30 days'))
  ORDER BY (m.status = 'checked') NULLS FIRST, c.ends_on NULLS LAST, c.created_at DESC
$$;
REVOKE ALL ON FUNCTION public.family_challenges(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.family_challenges(uuid) TO authenticated;

-- Staff: every challenge they can see, with how many are waiting to show and how many are checked.
CREATE OR REPLACE FUNCTION public.challenges_overview()
RETURNS TABLE (id uuid, team_id uuid, team_name text, title text, how_to text, demo_url text, points integer,
               starts_on date, ends_on date, active boolean, is_open boolean, waiting integer, checked integer,
               can_change boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.id, c.team_id, t.name, c.title, c.how_to, c.demo_url, c.points, c.starts_on, c.ends_on, c.active,
         (c.active AND c.starts_on <= (now() AT TIME ZONE 'Asia/Singapore')::date
          AND (c.ends_on IS NULL OR c.ends_on >= (now() AT TIME ZONE 'Asia/Singapore')::date)),
         (SELECT count(*) FROM public.challenge_marks m WHERE m.challenge_id = c.id AND m.status = 'done_at_home')::integer,
         (SELECT count(*) FROM public.challenge_marks m WHERE m.challenge_id = c.id AND m.status = 'checked')::integer,
         public.can_set_challenge(c.team_id)
  FROM public.skill_challenges c
  LEFT JOIN public.teams t ON t.id = c.team_id
  WHERE public.is_staff()
  ORDER BY c.active DESC, c.ends_on NULLS LAST, c.created_at DESC
$$;
REVOKE ALL ON FUNCTION public.challenges_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.challenges_overview() TO authenticated;

-- Staff: players for one challenge (its team, or one team for a club-wide challenge), with their mark.
-- Players marked "done at home" come first so the coach can see who to watch.
CREATE OR REPLACE FUNCTION public.challenge_players(p_challenge_id uuid, p_team_id uuid DEFAULT NULL)
RETURNS TABLE (player_id uuid, first_name text, last_name text, team_name text, status text, can_check boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT DISTINCT ON (p.id) p.id, p."firstName", p."lastName", t.name,
         COALESCE(m.status, 'not_done'), public.can_give_points(p.id)
  FROM public.skill_challenges c
  JOIN public.player_teams pt ON pt."teamId" = COALESCE(c.team_id, p_team_id)
  JOIN public.players p ON p.id = pt."playerId"
  JOIN public.teams t ON t.id = pt."teamId"
  LEFT JOIN public.challenge_marks m ON m.challenge_id = c.id AND m.player_id = p.id
  WHERE c.id = p_challenge_id AND public.is_staff()
  ORDER BY p.id
$$;
REVOKE ALL ON FUNCTION public.challenge_players(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.challenge_players(uuid, uuid) TO authenticated;

-- Staff: everyone on teams I help with who says "done at home" and is waiting to show me.
CREATE OR REPLACE FUNCTION public.challenges_waiting()
RETURNS TABLE (challenge_id uuid, title text, points integer, player_id uuid, first_name text, last_name text,
               team_name text, marked_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT DISTINCT ON (m.id) c.id, c.title, c.points, p.id, p."firstName", p."lastName", t.name, m.marked_at
  FROM public.challenge_marks m
  JOIN public.skill_challenges c ON c.id = m.challenge_id
  JOIN public.players p ON p.id = m.player_id
  JOIN public.player_teams pt ON pt."playerId" = p.id AND (c.team_id IS NULL OR pt."teamId" = c.team_id)
  JOIN public.teams t ON t.id = pt."teamId"
  WHERE m.status = 'done_at_home' AND public.is_staff() AND COALESCE(public.is_team_staff(t.id), false)
  ORDER BY m.id
$$;
REVOKE ALL ON FUNCTION public.challenges_waiting() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.challenges_waiting() TO authenticated;
