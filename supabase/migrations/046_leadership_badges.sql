-- 046 Leadership badges (Phase 3, last item). Additive.
-- One role log for the Players to Leaders pathway: captain, buddy to a younger player, young referee
-- and other roles. Coaches record a role for players on their teams (admins for anyone). Each entry
-- earns that role's points once, and every role a player has held shows as a badge (with how many
-- times). Ongoing roles (captain, buddy) stay current until a coach ends them.
-- Roles are an admin-editable list.

INSERT INTO public.point_rules (key, label, points, kind, sort_order)
VALUES ('leadership', 'Leadership role', 10, 'auto', 11)
ON CONFLICT (key) DO NOTHING;

-- 1. Roles ----------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.leadership_roles (
  key text PRIMARY KEY CHECK (key ~ '^[a-z][a-z0-9_]{1,39}$'),
  label text NOT NULL CHECK (length(btrim(label)) BETWEEN 1 AND 40),
  description text CHECK (length(description) <= 200),
  ongoing boolean NOT NULL DEFAULT false,     -- held for a while (captain) vs one day (referee a match)
  needs_buddy boolean NOT NULL DEFAULT false, -- pick the younger player they look after
  points integer NOT NULL DEFAULT 10 CHECK (points BETWEEN 0 AND 500),
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.leadership_roles (key, label, description, ongoing, needs_buddy, points, sort_order) VALUES
  ('captain',          'Captain',            'Leads the team on and off the pitch',             true,  false, 20, 1),
  ('vice_captain',     'Vice-captain',       'Supports the captain',                            true,  false, 10, 2),
  ('buddy',            'Buddy',              'Looks after a younger player',                    true,  true,  15, 3),
  ('young_referee',    'Young referee',      'Refereed a game',                                 false, false, 10, 4),
  ('game_facilitator', 'Game facilitator',   'Ran a game or drill for others',                  false, false, 10, 5),
  ('huddle_lead',      'Huddle leader',      'Led the team talk or huddle',                     false, false,  5, 6),
  ('scorekeeper',      'Scorekeeper',        'Kept score at a match',                           false, false,  5, 7),
  ('match_organiser',  'Match organiser',    'Helped run a match day',                          false, false, 10, 8),
  ('media_crew',       'Media crew',         'Took photos or clips for the club',               false, false,  5, 9)
ON CONFLICT (key) DO NOTHING;

-- 2. Role log -------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.role_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  role_key text NOT NULL REFERENCES public.leadership_roles(key) ON UPDATE CASCADE,
  team_id uuid REFERENCES public.teams(id) ON DELETE SET NULL,
  buddy_player_id uuid REFERENCES public.players(id) ON DELETE SET NULL,
  started_on date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Singapore')::date,
  ended_on date,                               -- ongoing roles: NULL while current; one-off: same day
  note text CHECK (length(note) <= 200),
  given_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ended_on IS NULL OR ended_on >= started_on),
  CHECK (buddy_player_id IS NULL OR buddy_player_id <> player_id)
);
CREATE INDEX IF NOT EXISTS role_log_player ON public.role_log (player_id, started_on DESC);
CREATE INDEX IF NOT EXISTS role_log_team ON public.role_log (team_id) WHERE ended_on IS NULL;

ALTER TABLE public.leadership_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.leadership_roles, public.role_log FROM anon, authenticated;
GRANT SELECT ON public.leadership_roles, public.role_log TO authenticated;
DROP POLICY IF EXISTS "Staff read roles" ON public.leadership_roles;
CREATE POLICY "Staff read roles" ON public.leadership_roles FOR SELECT TO authenticated USING (public.is_staff());
DROP POLICY IF EXISTS "Staff read role log" ON public.role_log;
CREATE POLICY "Staff read role log" ON public.role_log FOR SELECT TO authenticated USING (public.is_staff());

-- 3. Admin: the list of roles -------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_leadership_role(p_key text, p_label text, p_description text, p_ongoing boolean,
                                                       p_needs_buddy boolean, p_points integer, p_active boolean)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_key text := COALESCE(NULLIF(btrim(p_key), ''),
                         left(regexp_replace(regexp_replace(lower(btrim(p_label)), '[^a-z0-9]+', '_', 'g'), '^_+|_+$', '', 'g'), 40));
BEGIN
  IF NOT public.has_staff_role(ARRAY['admin']) THEN RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501'; END IF;
  IF v_key !~ '^[a-z]' THEN v_key := 'role_' || v_key; END IF;
  INSERT INTO public.leadership_roles (key, label, description, ongoing, needs_buddy, points, active, sort_order)
  VALUES (v_key, btrim(p_label), NULLIF(btrim(p_description), ''), p_ongoing, p_needs_buddy, p_points, p_active,
          (SELECT COALESCE(max(sort_order), 0) + 1 FROM public.leadership_roles))
  ON CONFLICT (key) DO UPDATE
    SET label = EXCLUDED.label, description = EXCLUDED.description, ongoing = EXCLUDED.ongoing,
        needs_buddy = EXCLUDED.needs_buddy, points = EXCLUDED.points, active = EXCLUDED.active, updated_at = now();
  RETURN v_key;
END;
$$;
REVOKE ALL ON FUNCTION public.save_leadership_role(text, text, text, boolean, boolean, integer, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_leadership_role(text, text, text, boolean, boolean, integer, boolean) TO authenticated;

-- 4. Coaches: record, end and remove roles ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.give_role(p_player_id uuid, p_role_key text, p_team_id uuid DEFAULT NULL,
                                            p_buddy_player_id uuid DEFAULT NULL, p_started_on date DEFAULT NULL,
                                            p_note text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.leadership_roles%ROWTYPE;
  v_today date := (now() AT TIME ZONE 'Asia/Singapore')::date;
  v_on date := COALESCE(p_started_on, (now() AT TIME ZONE 'Asia/Singapore')::date);
  v_id uuid;
  v_pts integer;
BEGIN
  IF NOT public.can_give_points(p_player_id) THEN RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM public.leadership_roles WHERE key = p_role_key AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'unknown role' USING ERRCODE = '22023'; END IF;
  IF v_on > v_today OR v_on < v_today - 365 THEN RAISE EXCEPTION 'pick a date in the last year' USING ERRCODE = '22023'; END IF;
  IF r.needs_buddy AND p_buddy_player_id IS NULL THEN RAISE EXCEPTION 'pick the younger player' USING ERRCODE = '22023'; END IF;
  IF p_team_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.player_teams
                                           WHERE "playerId" = p_player_id AND "teamId" = p_team_id) THEN
    RAISE EXCEPTION 'not on this team' USING ERRCODE = '22023';
  END IF;
  -- An ongoing role isn't given twice at once (same team).
  IF r.ongoing AND EXISTS (SELECT 1 FROM public.role_log WHERE player_id = p_player_id AND role_key = r.key
                           AND ended_on IS NULL AND team_id IS NOT DISTINCT FROM p_team_id
                           AND buddy_player_id IS NOT DISTINCT FROM p_buddy_player_id) THEN
    RAISE EXCEPTION 'already has this role' USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.role_log (player_id, role_key, team_id, buddy_player_id, started_on, ended_on, note, given_by)
  VALUES (p_player_id, r.key, p_team_id, CASE WHEN r.needs_buddy THEN p_buddy_player_id END, v_on,
          CASE WHEN r.ongoing THEN NULL ELSE v_on END, NULLIF(left(btrim(p_note), 200), ''), auth.uid())
  RETURNING id INTO v_id;

  SELECT points INTO v_pts FROM public.point_rules WHERE key = 'leadership' AND active;
  IF v_pts IS NOT NULL AND r.points > 0 THEN
    INSERT INTO public.point_awards (player_id, rule_key, points, note, source_ref, awarded_by, awarded_on)
    VALUES (p_player_id, 'leadership', r.points, r.label, 'role:' || v_id, auth.uid(), v_today)
    ON CONFLICT (player_id, rule_key, source_ref) DO NOTHING;
  END IF;

  IF to_regprocedure('public.queue_push(uuid,text,text,text,text,text)') IS NOT NULL THEN
    PERFORM public.queue_push(f.uid, 'updates', 'New badge: ' || r.label,
      public.push_child_name(p_player_id) || ' is ' || CASE WHEN r.ongoing THEN 'now ' ELSE 'today''s ' END
        || lower(r.label) || '!' || CASE WHEN r.points > 0 AND v_pts IS NOT NULL THEN ' +' || r.points || ' points.' ELSE '' END,
      '/family/points/' || p_player_id, 'role:' || v_id || ':' || f.uid)
    FROM (SELECT DISTINCT family_user_id AS uid FROM public.family_links
          WHERE player_id = p_player_id AND status = 'confirmed') f;
  END IF;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.give_role(uuid, text, uuid, uuid, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.give_role(uuid, text, uuid, uuid, date, text) TO authenticated;

-- Ends an ongoing role (the badge stays).
CREATE OR REPLACE FUNCTION public.end_role(p_entry_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  e public.role_log%ROWTYPE;
BEGIN
  SELECT * INTO e FROM public.role_log WHERE id = p_entry_id;
  IF NOT FOUND OR NOT public.can_give_points(e.player_id) THEN RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501'; END IF;
  UPDATE public.role_log SET ended_on = GREATEST(started_on, (now() AT TIME ZONE 'Asia/Singapore')::date)
  WHERE id = p_entry_id AND ended_on IS NULL;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.end_role(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.end_role(uuid) TO authenticated;

-- Removes an entry made by mistake, and its points (whoever recorded it, or an admin).
CREATE OR REPLACE FUNCTION public.remove_role(p_entry_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  e public.role_log%ROWTYPE;
BEGIN
  SELECT * INTO e FROM public.role_log WHERE id = p_entry_id;
  IF NOT FOUND OR NOT (e.given_by = auth.uid() OR public.has_staff_role(ARRAY['admin'])) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.point_awards WHERE player_id = e.player_id AND rule_key = 'leadership' AND source_ref = 'role:' || e.id;
  DELETE FROM public.role_log WHERE id = p_entry_id;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.remove_role(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_role(uuid) TO authenticated;

-- 5. Reading ---------------------------------------------------------------------------------------
-- Badges for one player: every role they've held, how many times, and whether it's current.
-- Staff, or the player's own family.
CREATE OR REPLACE FUNCTION public.player_badges(p_player_id uuid)
RETURNS TABLE (role_key text, label text, description text, times integer, current boolean, first_on date, last_on date)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.key, r.label, r.description, count(*)::int, bool_or(l.ended_on IS NULL), min(l.started_on), max(l.started_on)
  FROM public.role_log l JOIN public.leadership_roles r ON r.key = l.role_key
  WHERE l.player_id = p_player_id AND (public.is_staff() OR public.is_family_of(p_player_id))
  GROUP BY r.key, r.label, r.description, r.sort_order
  ORDER BY bool_or(l.ended_on IS NULL) DESC, r.sort_order
$$;
REVOKE ALL ON FUNCTION public.player_badges(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.player_badges(uuid) TO authenticated;

-- Staff: the role log, newest first, optionally for one team or one player.
CREATE OR REPLACE FUNCTION public.role_log_list(p_team_id uuid DEFAULT NULL, p_player_id uuid DEFAULT NULL,
                                                p_limit integer DEFAULT 200)
RETURNS TABLE (id uuid, player_id uuid, player_name text, role_key text, role_label text, ongoing boolean,
               team_id uuid, team_name text, buddy_name text, started_on date, ended_on date, note text,
               given_by_name text, can_remove boolean, can_end boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT l.id, l.player_id,
         COALESCE(NULLIF(btrim(p."preferredName"), ''), p."firstName") || ' ' || p."lastName",
         r.key, r.label, r.ongoing, l.team_id, t.name,
         COALESCE(NULLIF(btrim(b."preferredName"), ''), b."firstName") || ' ' || b."lastName",
         l.started_on, l.ended_on, l.note, u.name,
         (l.given_by = auth.uid() OR public.has_staff_role(ARRAY['admin'])),
         (l.ended_on IS NULL AND public.can_give_points(l.player_id))
  FROM public.role_log l
  JOIN public.players p ON p.id = l.player_id
  JOIN public.leadership_roles r ON r.key = l.role_key
  LEFT JOIN public.teams t ON t.id = l.team_id
  LEFT JOIN public.players b ON b.id = l.buddy_player_id
  LEFT JOIN public.users u ON u.id = l.given_by
  WHERE public.is_staff()
    AND (p_team_id IS NULL OR l.team_id = p_team_id
         OR EXISTS (SELECT 1 FROM public.player_teams pt WHERE pt."playerId" = l.player_id AND pt."teamId" = p_team_id))
    AND (p_player_id IS NULL OR l.player_id = p_player_id)
  ORDER BY (l.ended_on IS NULL AND r.ongoing) DESC, l.started_on DESC, l.created_at DESC
  LIMIT LEAST(GREATEST(p_limit, 1), 1000)
$$;
REVOKE ALL ON FUNCTION public.role_log_list(uuid, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.role_log_list(uuid, uuid, integer) TO authenticated;

-- Admin: the pathway at a glance (totals only), for a date range.
CREATE OR REPLACE FUNCTION public.leadership_summary(p_from date, p_to date)
RETURNS TABLE (role_key text, label text, entries integer, players integer, current_holders integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.key, r.label,
         count(l.id) FILTER (WHERE l.started_on BETWEEN p_from AND p_to)::int,
         count(DISTINCT l.player_id) FILTER (WHERE l.started_on BETWEEN p_from AND p_to)::int,
         count(DISTINCT l.player_id) FILTER (WHERE l.ended_on IS NULL)::int
  FROM public.leadership_roles r
  LEFT JOIN public.role_log l ON l.role_key = r.key
  WHERE public.has_staff_role(ARRAY['admin'])
  GROUP BY r.key, r.label, r.sort_order
  ORDER BY r.sort_order
$$;
REVOKE ALL ON FUNCTION public.leadership_summary(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leadership_summary(date, date) TO authenticated;
