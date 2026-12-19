-- 036 Superhero points (Phase 2). Additive.
-- * point_rules: what each thing is worth. Admins change the numbers and switch rules on or off.
-- * point_awards: every award, with the reason and the record it came from (brief: "Points" record).
-- * Automatic: checking in to an app session, being on time, and a streak bonus every N sessions in a row.
--   Undoing a check-in takes those back.
-- * Given by staff: effort, kindness, helping others, Player of the Day, match performance.
-- * Earlier points (Elston, 19 Dec: carry them over): the old attendance.points of every record that
--   didn't come from an app check-in, added live, so the old system's points keep counting until the move.

-- 1. Rules ---------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.point_rules (
  key text PRIMARY KEY,
  label text NOT NULL,
  points integer NOT NULL CHECK (points BETWEEN 0 AND 1000),
  kind text NOT NULL CHECK (kind IN ('auto', 'given')),
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.point_rules (key, label, points, kind, sort_order) VALUES
  ('check_in',      'Came to a session',   10, 'auto',  1),
  ('on_time',       'On time',              5, 'auto',  2),
  ('streak',        'Streak bonus',        20, 'auto',  3),
  ('effort',        'Effort',               5, 'given', 4),
  ('kindness',      'Kindness',             5, 'given', 5),
  ('helping',       'Helping others',       5, 'given', 6),
  ('player_of_day', 'Player of the Day',   20, 'given', 7),
  ('match',         'Match performance',   10, 'given', 8)
ON CONFLICT (key) DO NOTHING;

ALTER TABLE public.app_settings
  ADD COLUMN IF NOT EXISTS streak_length integer NOT NULL DEFAULT 4 CHECK (streak_length BETWEEN 2 AND 52);

ALTER TABLE public.point_rules ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.point_rules FROM anon, authenticated;
GRANT SELECT ON public.point_rules TO authenticated;
GRANT UPDATE (points, active, updated_at) ON public.point_rules TO authenticated;
DROP POLICY IF EXISTS "Signed-in users read point rules" ON public.point_rules;
CREATE POLICY "Signed-in users read point rules" ON public.point_rules FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Admins change point rules" ON public.point_rules;
CREATE POLICY "Admins change point rules" ON public.point_rules FOR UPDATE TO authenticated
  USING (public.has_staff_role(ARRAY['admin'])) WITH CHECK (public.has_staff_role(ARRAY['admin']));

-- 2. Awards --------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.point_awards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  rule_key text NOT NULL REFERENCES public.point_rules(key),
  points integer NOT NULL,
  note text CHECK (length(note) <= 200),
  session_id uuid REFERENCES public.sessions(id) ON DELETE CASCADE,
  source_ref text NOT NULL,            -- what it came from; one award per player, rule and source
  awarded_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  awarded_on date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Singapore')::date,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (player_id, rule_key, source_ref)
);
CREATE INDEX IF NOT EXISTS point_awards_player ON public.point_awards (player_id, created_at DESC);

ALTER TABLE public.point_awards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.point_awards FROM anon, authenticated;
GRANT SELECT ON public.point_awards TO authenticated;
DROP POLICY IF EXISTS "Staff read points" ON public.point_awards;
CREATE POLICY "Staff read points" ON public.point_awards FOR SELECT TO authenticated USING (public.is_staff());

-- 3. Earlier points from the old system ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.earlier_points(p_player_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(sum(a.points), 0)::integer
  FROM public.attendance a
  WHERE a."playerId" = p_player_id
    AND NOT EXISTS (SELECT 1 FROM public.session_attendance sa
                    WHERE sa.legacy_attendance_id = a.id AND sa.method <> 'legacy_import')
$$;
REVOKE ALL ON FUNCTION public.earlier_points(uuid) FROM PUBLIC, anon, authenticated;

-- 4. Automatic awards from app check-ins -----------------------------------------------------------
CREATE OR REPLACE FUNCTION public.award_checkin_points()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.session_attendance%ROWTYPE := COALESCE(NEW, OLD);
  s public.sessions%ROWTYPE;
  v_ref text := 'session:' || r.session_id;
  v_in boolean := TG_OP <> 'DELETE' AND NEW.status IN ('present', 'late');
  v_len integer;
  v_streak integer := 0;
  v_pts integer;
  x record;
BEGIN
  SELECT * INTO s FROM public.sessions WHERE id = r.session_id;
  IF NOT FOUND OR s.source <> 'app' OR r.method = 'legacy_import' THEN
    RETURN NULL;
  END IF;

  IF NOT v_in THEN
    DELETE FROM public.point_awards
    WHERE player_id = r.player_id AND source_ref = v_ref AND rule_key IN ('check_in', 'on_time', 'streak');
    RETURN NULL;
  END IF;

  SELECT points INTO v_pts FROM public.point_rules WHERE key = 'check_in' AND active;
  IF FOUND THEN
    INSERT INTO public.point_awards (player_id, rule_key, points, session_id, source_ref, awarded_by, awarded_on)
    VALUES (r.player_id, 'check_in', v_pts, r.session_id, v_ref, NEW.recorded_by, s.session_date)
    ON CONFLICT (player_id, rule_key, source_ref) DO NOTHING;
  END IF;

  IF NEW.status = 'present' THEN
    SELECT points INTO v_pts FROM public.point_rules WHERE key = 'on_time' AND active;
    IF FOUND THEN
      INSERT INTO public.point_awards (player_id, rule_key, points, session_id, source_ref, awarded_by, awarded_on)
      VALUES (r.player_id, 'on_time', v_pts, r.session_id, v_ref, NEW.recorded_by, s.session_date)
      ON CONFLICT (player_id, rule_key, source_ref) DO NOTHING;
    END IF;
  ELSE
    DELETE FROM public.point_awards WHERE player_id = r.player_id AND source_ref = v_ref AND rule_key = 'on_time';
  END IF;

  -- Streak: sessions in a row for this player (same kind of session: their team's, or study time),
  -- counting back from this one. Absent breaks it; excused doesn't count either way.
  SELECT streak_length INTO v_len FROM public.app_settings LIMIT 1;
  SELECT points INTO v_pts FROM public.point_rules WHERE key = 'streak' AND active;
  IF FOUND AND v_len IS NOT NULL THEN
    FOR x IN
      SELECT sa.status FROM public.session_attendance sa JOIN public.sessions ss ON ss.id = sa.session_id
      WHERE sa.player_id = r.player_id AND ss.source = 'app' AND ss.status <> 'cancelled'
        AND ss.team_id IS NOT DISTINCT FROM s.team_id AND ss.type = s.type
        AND (ss.session_date, COALESCE(ss.starts_at, ss.created_at)) <= (s.session_date, COALESCE(s.starts_at, s.created_at))
        AND sa.status <> 'excused'
      ORDER BY ss.session_date DESC, COALESCE(ss.starts_at, ss.created_at) DESC
    LOOP
      EXIT WHEN x.status NOT IN ('present', 'late');
      v_streak := v_streak + 1;
    END LOOP;
    IF v_streak > 0 AND v_streak % v_len = 0 THEN
      INSERT INTO public.point_awards (player_id, rule_key, points, note, session_id, source_ref, awarded_on)
      VALUES (r.player_id, 'streak', v_pts, v_streak || ' in a row', r.session_id, v_ref, s.session_date)
      ON CONFLICT (player_id, rule_key, source_ref) DO NOTHING;
    END IF;
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.award_checkin_points() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS session_attendance_points ON public.session_attendance;
CREATE TRIGGER session_attendance_points AFTER INSERT OR UPDATE OF status OR DELETE ON public.session_attendance
  FOR EACH ROW EXECUTE FUNCTION public.award_checkin_points();

-- Points for check-ins made before this update (app sessions only).
INSERT INTO public.point_awards (player_id, rule_key, points, session_id, source_ref, awarded_by, awarded_on)
SELECT sa.player_id, 'check_in', (SELECT points FROM public.point_rules WHERE key = 'check_in'), sa.session_id,
       'session:' || sa.session_id, sa.recorded_by, s.session_date
FROM public.session_attendance sa JOIN public.sessions s ON s.id = sa.session_id
WHERE s.source = 'app' AND sa.method <> 'legacy_import' AND sa.status IN ('present', 'late')
ON CONFLICT (player_id, rule_key, source_ref) DO NOTHING;
INSERT INTO public.point_awards (player_id, rule_key, points, session_id, source_ref, awarded_by, awarded_on)
SELECT sa.player_id, 'on_time', (SELECT points FROM public.point_rules WHERE key = 'on_time'), sa.session_id,
       'session:' || sa.session_id, sa.recorded_by, s.session_date
FROM public.session_attendance sa JOIN public.sessions s ON s.id = sa.session_id
WHERE s.source = 'app' AND sa.method <> 'legacy_import' AND sa.status = 'present'
ON CONFLICT (player_id, rule_key, source_ref) DO NOTHING;

-- 5. Who can give points to a player: admins and coaches, or staff/volunteers of one of the player's teams
CREATE OR REPLACE FUNCTION public.can_give_points(p_player_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_staff_role() IN ('admin', 'coach'), false)
      OR EXISTS (SELECT 1 FROM public.player_teams pt
                 WHERE pt."playerId" = p_player_id AND public.can_help_check_in(pt."teamId"))
$$;
REVOKE ALL ON FUNCTION public.can_give_points(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_give_points(uuid) TO authenticated;

-- Give points. Each given rule once per player per day.
CREATE OR REPLACE FUNCTION public.give_points(p_player_id uuid, p_rule_key text, p_note text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rule public.point_rules%ROWTYPE;
  v_today date := (now() AT TIME ZONE 'Asia/Singapore')::date;
  v_id uuid;
BEGIN
  IF NOT public.can_give_points(p_player_id) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_rule FROM public.point_rules WHERE key = p_rule_key;
  IF NOT FOUND OR v_rule.kind <> 'given' OR NOT v_rule.active THEN
    RAISE EXCEPTION 'unknown or switched-off reason' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.point_awards (player_id, rule_key, points, note, source_ref, awarded_by, awarded_on)
  VALUES (p_player_id, p_rule_key, v_rule.points, NULLIF(left(btrim(p_note), 200), ''), 'day:' || v_today,
          auth.uid(), v_today)
  ON CONFLICT (player_id, rule_key, source_ref) DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    RAISE EXCEPTION 'already given today' USING ERRCODE = '23505';
  END IF;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.give_points(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.give_points(uuid, text, text) TO authenticated;

-- Take back points that were given by hand (the giver, or an admin). Automatic ones follow check-ins.
CREATE OR REPLACE FUNCTION public.remove_points(p_award_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.point_awards a
  USING public.point_rules r
  WHERE a.id = p_award_id AND r.key = a.rule_key AND r.kind = 'given'
    AND (a.awarded_by = auth.uid() OR public.has_staff_role(ARRAY['admin']));
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.remove_points(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_points(uuid) TO authenticated;

-- 6. Reading points -----------------------------------------------------------------------------
-- Staff: totals for every player on a team (or all teams).
CREATE OR REPLACE FUNCTION public.team_points(p_team_id uuid DEFAULT NULL)
RETURNS TABLE (player_id uuid, first_name text, last_name text, team_id uuid, team_name text, my_team boolean,
               earlier integer, earned integer, total integer, today integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id, p."firstName", p."lastName", t.id, t.name, COALESCE(public.is_team_staff(t.id), false),
         public.earlier_points(p.id),
         COALESCE((SELECT sum(a.points) FROM public.point_awards a WHERE a.player_id = p.id), 0)::integer,
         public.earlier_points(p.id)
           + COALESCE((SELECT sum(a.points) FROM public.point_awards a WHERE a.player_id = p.id), 0)::integer,
         COALESCE((SELECT sum(a.points) FROM public.point_awards a WHERE a.player_id = p.id
                   AND a.awarded_on = (now() AT TIME ZONE 'Asia/Singapore')::date), 0)::integer
  FROM public.player_teams pt
  JOIN public.players p ON p.id = pt."playerId"
  JOIN public.teams t ON t.id = pt."teamId"
  WHERE public.is_staff() AND (p_team_id IS NULL OR t.id = p_team_id)
$$;
REVOKE ALL ON FUNCTION public.team_points(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.team_points(uuid) TO authenticated;

-- One player's points history: staff, or the player's own family. No other players are shown.
CREATE OR REPLACE FUNCTION public.player_points(p_player_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE WHEN public.is_staff() OR EXISTS (
           SELECT 1 FROM public.family_links fl
           WHERE fl.family_user_id = auth.uid() AND fl.status = 'confirmed' AND fl.player_id = p_player_id)
  THEN jsonb_build_object(
    'earlier', public.earlier_points(p_player_id),
    'earned', COALESCE((SELECT sum(points) FROM public.point_awards WHERE player_id = p_player_id), 0),
    'total', public.earlier_points(p_player_id)
             + COALESCE((SELECT sum(points) FROM public.point_awards WHERE player_id = p_player_id), 0),
    'recent', COALESCE((
      SELECT jsonb_agg(x ORDER BY x.created_at DESC) FROM (
        SELECT a.id, a.rule_key, r.label, a.points, a.note, a.awarded_on, a.created_at, r.kind,
               (r.kind = 'given' AND (a.awarded_by = auth.uid() OR public.has_staff_role(ARRAY['admin']))) AS can_remove
        FROM public.point_awards a JOIN public.point_rules r ON r.key = a.rule_key
        WHERE a.player_id = p_player_id
        ORDER BY a.created_at DESC LIMIT 30) x), '[]'::jsonb))
  END
$$;
REVOKE ALL ON FUNCTION public.player_points(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.player_points(uuid) TO authenticated;
