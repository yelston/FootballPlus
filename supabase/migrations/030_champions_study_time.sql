-- 030: Champions study time (brief, Phase 1; Elston chose one group for all Champions, 19 Dec)
-- A mentor or admin starts today's study time from the app and shows the same shared QR.
-- While it's open, a Champion's family sees "Study time" next to their team when they scan.
-- Absences fill in when the day ends (027's job) and count toward the 2-miss follow-up (028).
-- Study sessions have no team (team_id NULL, type 'study', programme Champions), and:
--   * only admins and mentors see who came, because that list is the list of Champions;
--   * they are NOT copied into the old attendance table, which every staff account reads.
-- Additive: new functions; three existing ones re-created (the legacy mirror, the
-- session_attendance read policy, close_finished_sessions).

-- 1. Who counts as a mentor --------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_champion_mentor()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.player_champions c WHERE c.mentor_id = auth.uid() AND c.active
  )
$$;
REVOKE ALL ON FUNCTION public.is_champion_mentor() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_champion_mentor() TO authenticated;

CREATE OR REPLACE FUNCTION public.can_run_study_time()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_staff_role(ARRAY['admin']) OR public.is_champion_mentor()
$$;
REVOKE ALL ON FUNCTION public.can_run_study_time() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_run_study_time() TO authenticated;

-- 2. Study attendance is hidden from other staff ---------------------------------------------
DROP POLICY IF EXISTS "Staff can view session attendance" ON public.session_attendance;
CREATE POLICY "Staff can view session attendance" ON public.session_attendance
  FOR SELECT TO authenticated
  USING (
    public.is_staff() AND (
      NOT EXISTS (SELECT 1 FROM public.sessions s WHERE s.id = session_id AND s.type = 'study')
      OR public.can_run_study_time()
    )
  );

-- 3. Don't copy study time into the old attendance table --------------------------------------
CREATE OR REPLACE FUNCTION public.mirror_checkin_to_legacy()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.sessions%ROWTYPE;
  v_att_id uuid;
  v_by uuid;
BEGIN
  IF current_setting('fp.mirroring', true) = 'on' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF OLD.method <> 'legacy_import' AND OLD.legacy_attendance_id IS NOT NULL THEN
      PERFORM set_config('fp.mirroring', 'on', true);
      DELETE FROM public.attendance WHERE id = OLD.legacy_attendance_id;
      PERFORM set_config('fp.mirroring', 'off', true);
    END IF;
    RETURN OLD;
  END IF;

  IF NEW.method = 'legacy_import' THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_session FROM public.sessions WHERE id = NEW.session_id;
  -- 030: study time (no team) stays out of the old table.
  IF v_session.source <> 'app' OR v_session.team_id IS NULL OR v_session.type = 'study' THEN
    RETURN NEW;
  END IF;

  v_by := COALESCE(NEW.recorded_by, v_session.created_by,
    (SELECT id FROM public.users WHERE role = 'admin' ORDER BY "createdAt" LIMIT 1));

  PERFORM set_config('fp.mirroring', 'on', true);

  IF NEW.legacy_attendance_id IS NOT NULL THEN
    UPDATE public.attendance SET
      status = CASE WHEN NEW.status IN ('present', 'late') THEN 'attended' ELSE NEW.status END,
      points = CASE WHEN NEW.status IN ('present', 'late') THEN 1 ELSE 0 END,
      reason = NEW.reason_note,
      "updatedByUserId" = v_by
    WHERE id = NEW.legacy_attendance_id;
  ELSE
    INSERT INTO public.attendance (date, "playerId", "teamId", points, "updatedByUserId", status, reason)
    VALUES (
      v_session.session_date, NEW.player_id, v_session.team_id,
      CASE WHEN NEW.status IN ('present', 'late') THEN 1 ELSE 0 END,
      v_by,
      CASE WHEN NEW.status IN ('present', 'late') THEN 'attended' ELSE NEW.status END,
      NEW.reason_note
    )
    ON CONFLICT (date, "playerId", "teamId") DO NOTHING
    RETURNING id INTO v_att_id;

    IF v_att_id IS NOT NULL THEN
      UPDATE public.session_attendance SET legacy_attendance_id = v_att_id WHERE id = NEW.id;
    END IF;
  END IF;

  PERFORM set_config('fp.mirroring', 'off', true);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.mirror_checkin_to_legacy() FROM PUBLIC, anon, authenticated;

-- 4. Today's study session ---------------------------------------------------------------------
-- Internal: today's open study session, if a mentor or admin has started one.
CREATE OR REPLACE FUNCTION public.open_study_session_today()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.id FROM public.sessions s
  WHERE s.type = 'study' AND s.team_id IS NULL AND s.source = 'app'
    AND s.session_date = (now() AT TIME ZONE 'Asia/Singapore')::date
    AND s.status IN ('scheduled', 'open')
    AND now() <= COALESCE(s.checkin_closes_at, s.ends_at,
                          (((now() AT TIME ZONE 'Asia/Singapore')::date + 1)::timestamp AT TIME ZONE 'Asia/Singapore'))
  ORDER BY s.starts_at DESC NULLS LAST
  LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.open_study_session_today() FROM PUBLIC, anon, authenticated;

-- Start (or reuse) today's study time. Mentors and admins.
CREATE OR REPLACE FUNCTION public.start_study_time()
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_today date := (now() AT TIME ZONE 'Asia/Singapore')::date;
BEGIN
  IF NOT public.can_run_study_time() THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  v_id := public.open_study_session_today();
  IF v_id IS NULL THEN
    INSERT INTO public.sessions
      (team_id, programme_id, type, session_date, starts_at, status, checkin_opens_at, checkin_closes_at, source, created_by)
    VALUES
      (NULL, (SELECT id FROM public.programmes WHERE name = 'Champions' LIMIT 1), 'study', v_today, now(), 'open', now(),
       ((v_today + 1)::timestamp AT TIME ZONE 'Asia/Singapore'), 'app', auth.uid())
    RETURNING id INTO v_id;
  END IF;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.start_study_time() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_study_time() TO authenticated;

-- Today's study list: every active Champion and whether they're in. Mentors and admins.
CREATE OR REPLACE FUNCTION public.study_time_today()
RETURNS TABLE (session_id uuid, player_id uuid, player_name text, mentor_name text, status text, checked_in_at timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session uuid;
BEGIN
  IF NOT public.can_run_study_time() THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  v_session := public.open_study_session_today();
  RETURN QUERY
  SELECT v_session, pl.id,
         trim(COALESCE(nullif(pl."preferredName", ''), pl."firstName") || ' ' || pl."lastName"),
         u.name, sa.status, sa.checked_in_at
  FROM public.player_champions c
  JOIN public.players pl ON pl.id = c.player_id
  LEFT JOIN public.users u ON u.id = c.mentor_id
  LEFT JOIN public.session_attendance sa ON sa.session_id = v_session AND sa.player_id = pl.id
  WHERE c.active
  ORDER BY 3;
END;
$$;
REVOKE ALL ON FUNCTION public.study_time_today() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.study_time_today() TO authenticated;

-- 5. Families: which of my children can check in to study time now -------------------------------
CREATE OR REPLACE FUNCTION public.my_study_today()
RETURNS TABLE (player_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.player_id
  FROM public.player_champions c
  JOIN public.family_links fl ON fl.player_id = c.player_id
  WHERE c.active AND fl.family_user_id = auth.uid() AND fl.status = 'confirmed'
    AND public.open_study_session_today() IS NOT NULL
$$;
REVOKE ALL ON FUNCTION public.my_study_today() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_study_today() TO authenticated;

-- Same answers as check_in_team (025), for study time.
CREATE OR REPLACE FUNCTION public.check_in_study(p_code text, p_player_id uuid)
RETURNS TABLE (result text, session_id uuid, team_name text, checkin_status text, checked_in_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
  v_now timestamptz := now();
  v_secret bytea;
  v_interval integer;
  v_step bigint;
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_session uuid;
  v_existing public.session_attendance%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'sign in first' USING ERRCODE = '42501';
  END IF;

  IF (SELECT count(*) FROM public.checkin_attempts ca
      WHERE ca.auth_user_id = v_uid AND ca.created_at > v_now - interval '10 minutes'
        AND ca.result IN ('bad_code', 'not_allowed')) >= 10 THEN
    INSERT INTO public.checkin_attempts (player_id, auth_user_id, result) VALUES (NULL, v_uid, 'rate_limited');
    RETURN QUERY SELECT 'rate_limited'::text, NULL::uuid, NULL::text, NULL::text, NULL::timestamptz;
    RETURN;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.family_links fl
                 WHERE fl.family_user_id = v_uid AND fl.player_id = p_player_id AND fl.status = 'confirmed') THEN
    INSERT INTO public.checkin_attempts (player_id, auth_user_id, result) VALUES (NULL, v_uid, 'not_allowed');
    RETURN QUERY SELECT 'not_allowed'::text, NULL::uuid, NULL::text, NULL::text, NULL::timestamptz;
    RETURN;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.player_champions c WHERE c.player_id = p_player_id AND c.active) THEN
    INSERT INTO public.checkin_attempts (player_id, auth_user_id, result) VALUES (p_player_id, v_uid, 'no_team');
    RETURN QUERY SELECT 'no_team'::text, NULL::uuid, NULL::text, NULL::text, NULL::timestamptz;
    RETURN;
  END IF;

  SELECT cs.checkin_secret, cs.interval_seconds INTO v_secret, v_interval FROM public.checkin_settings cs WHERE cs.id;
  v_step := floor(extract(epoch FROM v_now) / v_interval)::bigint;
  IF NOT (v_code = public.checkin_code_for_step(v_secret, v_step)
          OR (extract(epoch FROM v_now) - v_step * v_interval <= 120
              AND v_code = public.checkin_code_for_step(v_secret, v_step - 1))) THEN
    INSERT INTO public.checkin_attempts (player_id, auth_user_id, result) VALUES (p_player_id, v_uid, 'bad_code');
    RETURN QUERY SELECT 'bad_code'::text, NULL::uuid, NULL::text, NULL::text, NULL::timestamptz;
    RETURN;
  END IF;

  v_session := public.open_study_session_today();
  IF v_session IS NULL THEN
    INSERT INTO public.checkin_attempts (player_id, auth_user_id, result) VALUES (p_player_id, v_uid, 'outside_window');
    RETURN QUERY SELECT 'outside_window'::text, NULL::uuid, NULL::text, NULL::text, NULL::timestamptz;
    RETURN;
  END IF;

  SELECT * INTO v_existing FROM public.session_attendance sa
  WHERE sa.session_id = v_session AND sa.player_id = p_player_id;

  IF FOUND AND v_existing.status IN ('present', 'late') THEN
    INSERT INTO public.checkin_attempts (session_id, player_id, auth_user_id, result)
    VALUES (v_session, p_player_id, v_uid, 'duplicate');
    RETURN QUERY SELECT 'duplicate'::text, v_session, 'Study time'::text, v_existing.status, v_existing.checked_in_at;
    RETURN;
  END IF;

  IF FOUND THEN
    UPDATE public.session_attendance
    SET status = 'present', method = 'qr', checked_in_at = v_now, recorded_by = NULL, reason = NULL, reason_note = NULL
    WHERE id = v_existing.id;
  ELSE
    INSERT INTO public.session_attendance (session_id, player_id, status, method, checked_in_at, recorded_by)
    VALUES (v_session, p_player_id, 'present', 'qr', v_now, NULL);
  END IF;

  INSERT INTO public.checkin_attempts (session_id, player_id, auth_user_id, result)
  VALUES (v_session, p_player_id, v_uid, 'ok');

  RETURN QUERY SELECT 'ok'::text, v_session, 'Study time'::text, 'present'::text, v_now;
END;
$$;
REVOKE ALL ON FUNCTION public.check_in_study(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_in_study(text, uuid) TO authenticated;

-- 6. Mentors and admins check in (or undo) by hand ----------------------------------------------
CREATE OR REPLACE FUNCTION public.staff_study_check_in(p_player_id uuid, p_undo boolean DEFAULT false)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session uuid;
BEGIN
  IF NOT public.can_run_study_time() THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.player_champions c WHERE c.player_id = p_player_id AND c.active) THEN
    RAISE EXCEPTION 'not a Champion' USING ERRCODE = '22023';
  END IF;
  v_session := public.open_study_session_today();
  IF v_session IS NULL THEN
    v_session := public.start_study_time();
  END IF;

  IF p_undo THEN
    DELETE FROM public.session_attendance WHERE session_id = v_session AND player_id = p_player_id;
    RETURN 'undone';
  END IF;

  INSERT INTO public.session_attendance (session_id, player_id, status, method, checked_in_at, recorded_by)
  VALUES (v_session, p_player_id, 'present', 'coach_manual', now(), auth.uid())
  ON CONFLICT (session_id, player_id) DO UPDATE
    SET status = 'present', method = 'coach_manual', checked_in_at = now(), recorded_by = auth.uid(),
        reason = NULL, reason_note = NULL
    WHERE public.session_attendance.status NOT IN ('present', 'late');
  RETURN 'ok';
END;
$$;
REVOKE ALL ON FUNCTION public.staff_study_check_in(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_study_check_in(uuid, boolean) TO authenticated;

-- 7. Absences when the day ends: study time's list is every active Champion ----------------------
CREATE OR REPLACE FUNCTION public.close_finished_sessions()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
  v_rows integer;
  v_total integer := 0;
  v_closed integer := 0;
BEGIN
  IF auth.uid() IS NOT NULL AND public.current_staff_role() IS NULL THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;

  FOR r IN
    SELECT s.id, s.team_id, s.session_date, s.type
    FROM public.sessions s
    WHERE s.source = 'app'
      AND s.status IN ('scheduled', 'open')
      AND (s.team_id IS NOT NULL OR s.type = 'study')
      AND COALESCE(s.ends_at, s.checkin_closes_at,
                   ((s.session_date + 1)::timestamp AT TIME ZONE 'Asia/Singapore')) <= now()
    FOR UPDATE SKIP LOCKED
  LOOP
    IF r.team_id IS NULL THEN
      INSERT INTO public.session_attendance (session_id, player_id, status, method)
      SELECT r.id, c.player_id, 'absent', 'auto'
      FROM public.player_champions c
      WHERE c.active
      ON CONFLICT (session_id, player_id) DO NOTHING;
    ELSE
      INSERT INTO public.session_attendance (session_id, player_id, status, method)
      SELECT r.id, pt."playerId", 'absent', 'auto'
      FROM public.player_teams pt
      WHERE pt."teamId" = r.team_id
        AND NOT EXISTS (
          SELECT 1 FROM public.session_attendance sa2
          JOIN public.sessions s2 ON s2.id = sa2.session_id
          WHERE sa2.player_id = pt."playerId" AND s2.team_id = r.team_id
            AND s2.session_date = r.session_date AND s2.id <> r.id
        )
      ON CONFLICT (session_id, player_id) DO NOTHING;
    END IF;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    v_total := v_total + v_rows;
    v_closed := v_closed + 1;

    -- Study time needs no coach confirm, so it goes straight to confirmed.
    UPDATE public.sessions
    SET status = CASE WHEN r.team_id IS NULL THEN 'confirmed' ELSE 'closed' END, updated_at = now()
    WHERE id = r.id;
  END LOOP;

  IF v_closed > 0 THEN
    PERFORM public.check_missed_sessions();
  END IF;
  RETURN v_total;
END;
$$;
