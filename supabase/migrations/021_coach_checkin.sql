-- Phase 1, step 2: what the coach screens need.
--
-- * get_session_checkin_key(): gives team staff the session's QR secret so the
--   coach's phone can show the rotating code, even offline.
-- * confirm_session(): end-of-session confirm; anyone on the roster who isn't
--   recorded yet is marked absent.
-- * New check-ins are copied back into the old attendance table, so the current
--   dashboard and reports keep counting them until they move to the new tables.
-- * Defaults so the app doesn't have to send who created or recorded a row.
--
-- Additive and idempotent.

ALTER TABLE public.sessions ALTER COLUMN created_by SET DEFAULT auth.uid();
ALTER TABLE public.session_attendance ALTER COLUMN recorded_by SET DEFAULT auth.uid();

-- 1. QR key for the coach's phone ---------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_session_checkin_key(p_session_id uuid)
RETURNS TABLE (secret_hex text, interval_seconds integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_team uuid;
  v_interval integer;
BEGIN
  SELECT s.team_id, s.checkin_interval_seconds INTO v_team, v_interval
  FROM public.sessions s WHERE s.id = p_session_id AND s.source = 'app';
  IF NOT FOUND OR NOT public.is_team_staff(v_team) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.session_secrets (session_id) VALUES (p_session_id)
  ON CONFLICT (session_id) DO NOTHING;

  RETURN QUERY
  SELECT encode(ss.checkin_secret, 'hex'), v_interval
  FROM public.session_secrets ss WHERE ss.session_id = p_session_id;
END;
$$;

REVOKE ALL ON FUNCTION public.get_session_checkin_key(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_session_checkin_key(uuid) TO authenticated;

-- 2. End-of-session confirm ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.confirm_session(p_session_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_team uuid;
  v_marked integer;
BEGIN
  SELECT s.team_id INTO v_team FROM public.sessions s
  WHERE s.id = p_session_id AND s.source = 'app' AND s.status <> 'cancelled';
  IF NOT FOUND OR NOT public.is_team_staff(v_team) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.session_attendance (session_id, player_id, status, method, recorded_by)
  SELECT p_session_id, pt."playerId", 'absent', 'coach_manual', auth.uid()
  FROM public.player_teams pt
  WHERE pt."teamId" = v_team
  ON CONFLICT (session_id, player_id) DO NOTHING;
  GET DIAGNOSTICS v_marked = ROW_COUNT;

  UPDATE public.sessions
  SET status = 'confirmed', confirmed_by = auth.uid(), confirmed_at = now()
  WHERE id = p_session_id;

  RETURN v_marked;
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_session(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_session(uuid) TO authenticated;

-- 3. Keep the two directions from echoing -------------------------------------------
-- Same as 020's mirror, plus a guard: when a new check-in is being copied back
-- into public.attendance, this trigger must not copy it forward again.

CREATE OR REPLACE FUNCTION public.mirror_legacy_attendance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session uuid;
BEGIN
  IF current_setting('fp.mirroring', true) = 'on' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.session_attendance WHERE legacy_attendance_id = OLD.id;
    RETURN OLD;
  END IF;

  v_session := public.legacy_session_for(NEW."teamId", NEW.date);

  IF TG_OP = 'UPDATE' THEN
    DELETE FROM public.session_attendance
    WHERE legacy_attendance_id = NEW.id AND session_id <> v_session;
  END IF;

  INSERT INTO public.session_attendance
    (session_id, player_id, status, reason, reason_note, method, recorded_by, legacy_attendance_id, created_at)
  VALUES (
    v_session, NEW."playerId",
    CASE NEW.status WHEN 'attended' THEN 'present' ELSE NEW.status END,
    public.legacy_reason_code(NEW.reason), NEW.reason,
    'legacy_import', NEW."updatedByUserId", NEW.id, NEW."createdAt"
  )
  ON CONFLICT (session_id, player_id) DO UPDATE SET
    status = EXCLUDED.status,
    reason = EXCLUDED.reason,
    reason_note = EXCLUDED.reason_note,
    recorded_by = EXCLUDED.recorded_by,
    legacy_attendance_id = EXCLUDED.legacy_attendance_id
  WHERE public.session_attendance.method = 'legacy_import';

  RETURN NEW;
END;
$$;

-- 4. Copy new check-ins back into public.attendance -----------------------------------
-- Only for sessions made in the app (source = app). Present and late count as
-- attended with 1 point; absent and excused get 0 points, as migration 017 does.
-- If the old screen already has a row for that player, team and date, the old
-- row is left alone and the new one isn't linked, so nothing is counted twice.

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
  IF v_session.source <> 'app' THEN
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

DROP TRIGGER IF EXISTS session_attendance_mirror_to_legacy ON public.session_attendance;
CREATE TRIGGER session_attendance_mirror_to_legacy
  AFTER INSERT OR UPDATE OF status, reason_note ON public.session_attendance
  FOR EACH ROW EXECUTE FUNCTION public.mirror_checkin_to_legacy();
DROP TRIGGER IF EXISTS session_attendance_mirror_delete ON public.session_attendance;
CREATE TRIGGER session_attendance_mirror_delete
  AFTER DELETE ON public.session_attendance
  FOR EACH ROW EXECUTE FUNCTION public.mirror_checkin_to_legacy();
