-- 037 Team goals (Phase 2). Additive.
-- Players pool points to unlock something for others (brief: e.g. equipment for younger squads).
-- A goal fills up with the points the team's players earn from its start date (to its end date, if set).
-- Players keep their own points: pooling doesn't spend them.
-- team_id NULL = a club-wide goal everyone fills together (admins only).

CREATE TABLE IF NOT EXISTS public.team_goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid REFERENCES public.teams(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 80),
  reward text CHECK (length(reward) <= 200),
  target_points integer NOT NULL CHECK (target_points BETWEEN 10 AND 1000000),
  starts_on date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Singapore')::date,
  ends_on date,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'achieved', 'cancelled')),
  achieved_on date,
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_on IS NULL OR ends_on >= starts_on)
);
CREATE INDEX IF NOT EXISTS team_goals_team ON public.team_goals (team_id, status);

ALTER TABLE public.team_goals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.team_goals FROM anon, authenticated;
GRANT SELECT ON public.team_goals TO authenticated;
DROP POLICY IF EXISTS "Staff read team goals" ON public.team_goals;
CREATE POLICY "Staff read team goals" ON public.team_goals FOR SELECT TO authenticated USING (public.is_staff());

-- Points a goal has collected so far.
CREATE OR REPLACE FUNCTION public.team_goal_points(p_goal_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(sum(a.points), 0)::integer
  FROM public.team_goals g
  JOIN public.point_awards a ON a.awarded_on >= g.starts_on AND (g.ends_on IS NULL OR a.awarded_on <= g.ends_on)
  WHERE g.id = p_goal_id
    AND (g.team_id IS NULL OR EXISTS (SELECT 1 FROM public.player_teams pt
                                      WHERE pt."playerId" = a.player_id AND pt."teamId" = g.team_id))
$$;
REVOKE ALL ON FUNCTION public.team_goal_points(uuid) FROM PUBLIC, anon, authenticated;

-- Mark goals reached when new points arrive.
CREATE OR REPLACE FUNCTION public.check_team_goals()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.team_goals g
  SET status = 'achieved', achieved_on = (now() AT TIME ZONE 'Asia/Singapore')::date
  WHERE g.status = 'active'
    AND (g.team_id IS NULL OR g.team_id IN (SELECT pt."teamId" FROM public.player_teams pt
                                            WHERE pt."playerId" IN (SELECT player_id FROM new_awards)))
    AND public.team_goal_points(g.id) >= g.target_points;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.check_team_goals() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS point_awards_goals ON public.point_awards;
CREATE TRIGGER point_awards_goals AFTER INSERT ON public.point_awards
  REFERENCING NEW TABLE AS new_awards
  FOR EACH STATEMENT EXECUTE FUNCTION public.check_team_goals();

-- Who can set a goal: admins for any team or the whole club; coaches/staff/volunteers for their own team.
CREATE OR REPLACE FUNCTION public.can_set_team_goal(p_team_id uuid)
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
REVOKE ALL ON FUNCTION public.can_set_team_goal(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_set_team_goal(uuid) TO authenticated;

-- Add (p_goal_id NULL) or change a goal.
CREATE OR REPLACE FUNCTION public.save_team_goal(p_team_id uuid, p_title text, p_reward text, p_target integer,
                                                 p_ends_on date DEFAULT NULL, p_goal_id uuid DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_old public.team_goals%ROWTYPE;
BEGIN
  IF p_goal_id IS NOT NULL THEN
    SELECT * INTO v_old FROM public.team_goals WHERE id = p_goal_id;
    IF NOT FOUND OR NOT public.can_set_team_goal(v_old.team_id) THEN
      RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
    END IF;
    p_team_id := v_old.team_id;   -- a goal stays with its team
  ELSIF NOT public.can_set_team_goal(p_team_id) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(btrim(p_title), '') = '' OR p_target IS NULL OR p_target < 10 THEN
    RAISE EXCEPTION 'give the goal a name and a target of at least 10 points' USING ERRCODE = '22023';
  END IF;

  IF p_goal_id IS NULL THEN
    INSERT INTO public.team_goals (team_id, title, reward, target_points, ends_on, created_by)
    VALUES (p_team_id, btrim(p_title), NULLIF(btrim(p_reward), ''), p_target, p_ends_on, auth.uid())
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.team_goals
    SET title = btrim(p_title), reward = NULLIF(btrim(p_reward), ''), target_points = p_target, ends_on = p_ends_on
    WHERE id = p_goal_id RETURNING id INTO v_id;
  END IF;
  -- A lower target may already be reached; a higher one may reopen a reached goal.
  UPDATE public.team_goals g
  SET status = CASE WHEN public.team_goal_points(g.id) >= g.target_points THEN 'achieved' ELSE 'active' END,
      achieved_on = CASE WHEN public.team_goal_points(g.id) >= g.target_points
                         THEN COALESCE(g.achieved_on, (now() AT TIME ZONE 'Asia/Singapore')::date) END
  WHERE g.id = v_id AND g.status <> 'cancelled';
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.save_team_goal(uuid, text, text, integer, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_team_goal(uuid, text, text, integer, date, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.cancel_team_goal(p_goal_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_team uuid;
BEGIN
  SELECT team_id INTO v_team FROM public.team_goals WHERE id = p_goal_id;
  IF NOT FOUND OR NOT public.can_set_team_goal(v_team) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  UPDATE public.team_goals SET status = 'cancelled' WHERE id = p_goal_id;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.cancel_team_goal(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_team_goal(uuid) TO authenticated;

-- Goals with progress. Staff see every goal; a family sees the goals of their children's teams and
-- club-wide goals. Cancelled goals and goals reached more than 30 days ago are left out for families.
CREATE OR REPLACE FUNCTION public.team_goals_progress()
RETURNS TABLE (id uuid, team_id uuid, team_name text, title text, reward text, target_points integer, points integer,
               starts_on date, ends_on date, status text, achieved_on date, can_change boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT g.id, g.team_id, t.name, g.title, g.reward, g.target_points, public.team_goal_points(g.id),
         g.starts_on, g.ends_on, g.status, g.achieved_on, public.can_set_team_goal(g.team_id)
  FROM public.team_goals g
  LEFT JOIN public.teams t ON t.id = g.team_id
  WHERE public.is_staff()
     OR (g.status <> 'cancelled'
         AND (g.status = 'active' OR g.achieved_on >= (now() AT TIME ZONE 'Asia/Singapore')::date - 30)
         AND (g.team_id IS NULL OR g.team_id IN (
               SELECT pt."teamId" FROM public.player_teams pt
               JOIN public.family_links fl ON fl.player_id = pt."playerId"
               WHERE fl.family_user_id = auth.uid() AND fl.status = 'confirmed'))
         AND EXISTS (SELECT 1 FROM public.family_links fl
                     WHERE fl.family_user_id = auth.uid() AND fl.status = 'confirmed'))
  ORDER BY (g.status = 'active') DESC, g.created_at DESC
$$;
REVOKE ALL ON FUNCTION public.team_goals_progress() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.team_goals_progress() TO authenticated;
