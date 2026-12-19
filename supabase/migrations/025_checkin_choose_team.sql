-- 025: simpler check-in (Elston, 19 Dec 2026).
--
-- * Players on two teams choose which team they're checking in for.
-- * my_player_teams(): the teams of each confirmed child on this login.
-- * check_in_team(code, player, team): like check_in() but for the chosen team.
--   The first scan starts today's session for that team; no coach setup needed.
--   A scan is final attendance; coaches no longer have to confirm.
--
-- Additive only: check_in() from 023 stays as it is. Safe to run more than once.

CREATE OR REPLACE FUNCTION public.my_player_teams()
RETURNS TABLE (player_id uuid, team_id uuid, team_name text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT pt."playerId", t.id, t.name
  FROM public.player_teams pt
  JOIN public.teams t ON t.id = pt."teamId"
  WHERE pt."playerId" IN (SELECT fl.player_id FROM public.family_links fl
                          WHERE fl.family_user_id = auth.uid() AND fl.status = 'confirmed'
                            AND fl.player_id IS NOT NULL)
  ORDER BY t.name;
$$;

CREATE OR REPLACE FUNCTION public.check_in_team(p_code text, p_player_id uuid, p_team_id uuid)
RETURNS TABLE (result text, session_id uuid, team_name text, checkin_status text, checked_in_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
  v_now timestamptz := now();
  v_today date := (now() AT TIME ZONE 'Asia/Singapore')::date;
  v_secret bytea;
  v_interval integer;
  v_step bigint;
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_session public.sessions%ROWTYPE;
  v_team record;
  v_status text;
  v_existing public.session_attendance%ROWTYPE;
  v_day_end timestamptz := ((v_today + 1)::timestamp AT TIME ZONE 'Asia/Singapore');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'sign in first' USING ERRCODE = '42501';
  END IF;

  -- Too many wrong tries in 10 minutes: stop guessing.
  IF (SELECT count(*) FROM public.checkin_attempts ca
      WHERE ca.auth_user_id = v_uid AND ca.created_at > v_now - interval '10 minutes'
        AND ca.result IN ('bad_code', 'not_allowed')) >= 10 THEN
    INSERT INTO public.checkin_attempts (player_id, auth_user_id, result) VALUES (NULL, v_uid, 'rate_limited');
    RETURN QUERY SELECT 'rate_limited'::text, NULL::uuid, NULL::text, NULL::text, NULL::timestamptz;
    RETURN;
  END IF;

  -- The login must be a confirmed parent of this player.
  IF NOT EXISTS (SELECT 1 FROM public.family_links fl
                 WHERE fl.family_user_id = v_uid AND fl.player_id = p_player_id AND fl.status = 'confirmed') THEN
    INSERT INTO public.checkin_attempts (player_id, auth_user_id, result) VALUES (NULL, v_uid, 'not_allowed');
    RETURN QUERY SELECT 'not_allowed'::text, NULL::uuid, NULL::text, NULL::text, NULL::timestamptz;
    RETURN;
  END IF;

  -- The chosen team must be one of the player's teams.
  IF NOT EXISTS (SELECT 1 FROM public.player_teams pt
                 WHERE pt."playerId" = p_player_id AND pt."teamId" = p_team_id) THEN
    INSERT INTO public.checkin_attempts (player_id, auth_user_id, result) VALUES (p_player_id, v_uid, 'no_team');
    RETURN QUERY SELECT 'no_team'::text, NULL::uuid, NULL::text, NULL::text, NULL::timestamptz;
    RETURN;
  END IF;

  -- Current code, or the previous one for 2 minutes after it changes.
  SELECT cs.checkin_secret, cs.interval_seconds INTO v_secret, v_interval FROM public.checkin_settings cs WHERE cs.id;
  v_step := floor(extract(epoch FROM v_now) / v_interval)::bigint;
  IF NOT (v_code = public.checkin_code_for_step(v_secret, v_step)
          OR (extract(epoch FROM v_now) - v_step * v_interval <= 120
              AND v_code = public.checkin_code_for_step(v_secret, v_step - 1))) THEN
    INSERT INTO public.checkin_attempts (player_id, auth_user_id, result) VALUES (p_player_id, v_uid, 'bad_code');
    RETURN QUERY SELECT 'bad_code'::text, NULL::uuid, NULL::text, NULL::text, NULL::timestamptz;
    RETURN;
  END IF;

  -- Today's session for the chosen team that is open for check-in now.
  SELECT s.* INTO v_session
  FROM public.sessions s
  WHERE s.team_id = p_team_id AND s.source = 'app' AND s.session_date = v_today AND s.status <> 'cancelled'
    AND v_now >= coalesce(s.checkin_opens_at, s.starts_at - interval '30 minutes', '-infinity')
    AND v_now <= coalesce(s.checkin_closes_at, s.ends_at, v_day_end)
  ORDER BY s.starts_at NULLS LAST
  LIMIT 1;

  IF NOT FOUND THEN
    -- No coach setup needed: the first scan starts today's session for the team
    -- (Elston, 16 and 19 Dec). If a coach-planned session has already ended,
    -- check-in for it is closed.
    IF EXISTS (SELECT 1 FROM public.sessions s
               WHERE s.team_id = p_team_id AND s.session_date = v_today
                 AND s.source = 'app' AND s.status <> 'cancelled'
                 AND v_now > coalesce(s.checkin_closes_at, s.ends_at, v_day_end)) THEN
      INSERT INTO public.checkin_attempts (player_id, auth_user_id, result) VALUES (p_player_id, v_uid, 'outside_window');
      RETURN QUERY SELECT 'outside_window'::text, NULL::uuid, NULL::text, NULL::text, NULL::timestamptz;
      RETURN;
    END IF;

    INSERT INTO public.sessions
      (team_id, session_date, starts_at, ends_at, status, checkin_opens_at, checkin_closes_at, source, created_by)
    VALUES
      (p_team_id, v_today, v_now, NULL, 'open', v_now, v_day_end, 'app', NULL)
    RETURNING * INTO v_session;
  END IF;

  SELECT t.name INTO v_team FROM public.teams t WHERE t.id = v_session.team_id;

  v_status := CASE WHEN v_session.starts_at IS NOT NULL AND v_now > v_session.starts_at + interval '10 minutes'
                   THEN 'late' ELSE 'present' END;

  SELECT * INTO v_existing FROM public.session_attendance sa
  WHERE sa.session_id = v_session.id AND sa.player_id = p_player_id;

  IF FOUND AND v_existing.status IN ('present', 'late') THEN
    INSERT INTO public.checkin_attempts (session_id, player_id, auth_user_id, result)
    VALUES (v_session.id, p_player_id, v_uid, 'duplicate');
    RETURN QUERY SELECT 'duplicate'::text, v_session.id, v_team.name, v_existing.status, v_existing.checked_in_at;
    RETURN;
  END IF;

  IF FOUND THEN
    -- Marked absent or excused earlier (e.g. after confirm), but they're here.
    UPDATE public.session_attendance
    SET status = v_status, method = 'qr', checked_in_at = v_now, recorded_by = NULL, reason = NULL, reason_note = NULL
    WHERE id = v_existing.id;
  ELSE
    INSERT INTO public.session_attendance (session_id, player_id, status, method, checked_in_at, recorded_by)
    VALUES (v_session.id, p_player_id, v_status, 'qr', v_now, NULL);
  END IF;

  INSERT INTO public.checkin_attempts (session_id, player_id, auth_user_id, result)
  VALUES (v_session.id, p_player_id, v_uid, 'ok');

  RETURN QUERY SELECT 'ok'::text, v_session.id, v_team.name, v_status, v_now;
END;
$$;

REVOKE ALL ON FUNCTION public.my_player_teams() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_player_teams() TO authenticated;
REVOKE ALL ON FUNCTION public.check_in_team(text, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_in_team(text, uuid, uuid) TO authenticated;
