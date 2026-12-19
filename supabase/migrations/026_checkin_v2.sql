-- 026: check-in v2 (Elston, 19 Dec 2026). Additive; safe to run more than once.
--
-- * my_teams_today(): each confirmed child's teams, with how many players have
--   checked in for that team today (shown as "9 checking in now" when a player
--   on two teams picks one).
-- * staff_check_in(team, player) / staff_undo_check_in(team, player): check a
--   player in by hand. Coaches and admins can help ANY team, not only their own
--   (Elston: "so that they can help one another"). Team volunteers and managers
--   can still check in their own teams. Starts today's session if none exists.

CREATE OR REPLACE FUNCTION public.my_teams_today()
RETURNS TABLE (player_id uuid, team_id uuid, team_name text, checked_in_today integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT pt."playerId", t.id, t.name,
         (SELECT count(DISTINCT sa.player_id)::integer
            FROM public.sessions s
            JOIN public.session_attendance sa ON sa.session_id = s.id
           WHERE s.team_id = t.id AND s.source = 'app' AND s.status <> 'cancelled'
             AND s.session_date = (now() AT TIME ZONE 'Asia/Singapore')::date
             AND sa.status IN ('present', 'late'))
  FROM public.player_teams pt
  JOIN public.teams t ON t.id = pt."teamId"
  WHERE pt."playerId" IN (SELECT fl.player_id FROM public.family_links fl
                          WHERE fl.family_user_id = auth.uid() AND fl.status = 'confirmed'
                            AND fl.player_id IS NOT NULL)
  ORDER BY t.name;
$$;

CREATE OR REPLACE FUNCTION public.can_help_check_in(p_team_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_staff_role() IN ('admin', 'coach'), false)
         OR COALESCE(public.is_team_staff(p_team_id), false);
$$;

CREATE OR REPLACE FUNCTION public.staff_check_in(p_team_id uuid, p_player_id uuid)
RETURNS TABLE (session_id uuid, checkin_status text, checked_in_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
  v_now timestamptz := now();
  v_today date := (now() AT TIME ZONE 'Asia/Singapore')::date;
  v_day_end timestamptz := (((now() AT TIME ZONE 'Asia/Singapore')::date + 1)::timestamp AT TIME ZONE 'Asia/Singapore');
  v_session public.sessions%ROWTYPE;
  v_status text;
  v_row public.session_attendance%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT COALESCE(public.can_help_check_in(p_team_id), false) THEN
    RAISE EXCEPTION 'not allowed to check in for this team' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.player_teams pt
                 WHERE pt."teamId" = p_team_id AND pt."playerId" = p_player_id) THEN
    RAISE EXCEPTION 'player is not on this team' USING ERRCODE = '22023';
  END IF;

  -- Today's session for the team (latest), or start one, like a first scan does.
  SELECT s.* INTO v_session FROM public.sessions s
  WHERE s.team_id = p_team_id AND s.source = 'app' AND s.session_date = v_today AND s.status <> 'cancelled'
  ORDER BY s.starts_at DESC NULLS LAST
  LIMIT 1;
  IF NOT FOUND THEN
    INSERT INTO public.sessions
      (team_id, session_date, starts_at, ends_at, status, checkin_opens_at, checkin_closes_at, source, created_by)
    VALUES (p_team_id, v_today, v_now, NULL, 'open', v_now, v_day_end, 'app', v_uid)
    RETURNING * INTO v_session;
  END IF;

  -- Late only when a coach planned a start time and it's 10+ minutes past.
  v_status := CASE WHEN v_session.ends_at IS NOT NULL AND v_session.starts_at IS NOT NULL
                        AND v_now > v_session.starts_at + interval '10 minutes'
                   THEN 'late' ELSE 'present' END;

  SELECT * INTO v_row FROM public.session_attendance sa
  WHERE sa.session_id = v_session.id AND sa.player_id = p_player_id;
  IF FOUND AND v_row.status IN ('present', 'late') THEN
    RETURN QUERY SELECT v_session.id, v_row.status, v_row.checked_in_at;
    RETURN;
  END IF;

  INSERT INTO public.session_attendance (session_id, player_id, status, method, checked_in_at, recorded_by)
  VALUES (v_session.id, p_player_id, v_status, 'coach_manual', v_now, v_uid)
  ON CONFLICT (session_id, player_id) DO UPDATE
    SET status = EXCLUDED.status, method = 'coach_manual', checked_in_at = EXCLUDED.checked_in_at,
        recorded_by = EXCLUDED.recorded_by, reason = NULL, reason_note = NULL;

  RETURN QUERY SELECT v_session.id, v_status, v_now;
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_undo_check_in(p_team_id uuid, p_player_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer;
BEGIN
  IF auth.uid() IS NULL OR NOT COALESCE(public.can_help_check_in(p_team_id), false) THEN
    RAISE EXCEPTION 'not allowed to check in for this team' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.session_attendance sa
  USING public.sessions s
  WHERE sa.session_id = s.id AND sa.player_id = p_player_id
    AND s.team_id = p_team_id AND s.source = 'app'
    AND s.session_date = (now() AT TIME ZONE 'Asia/Singapore')::date
    AND sa.status IN ('present', 'late');
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.my_teams_today() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_teams_today() TO authenticated;
REVOKE ALL ON FUNCTION public.can_help_check_in(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_help_check_in(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.staff_check_in(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_check_in(uuid, uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.staff_undo_check_in(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_undo_check_in(uuid, uuid) TO authenticated;
