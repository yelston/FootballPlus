-- 041 Wellbeing check (Phase 2). Additive.
-- Brief: after checking in, the player taps how they feel from 1 to 5. A 1 or 2 opens a follow-up
-- for their mentor (or the team's main coach until a mentor is set), in the same Follow-ups list as
-- the 2-missed-sessions alert (028).
-- * wellbeing_checks: one answer per player per session; they can change it the same day.
-- * Who sees answers: admins, the player's mentor, and staff of the session's team. Families send
--   answers through record_wellbeing() and never read the table.
-- * player_alerts: kind now allows 'low_wellbeing'; new columns link the check and its score.

-- 1. Answers ------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.wellbeing_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  score smallint NOT NULL CHECK (score BETWEEN 1 AND 5),
  answered_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (player_id, session_id)
);
CREATE INDEX IF NOT EXISTS wellbeing_checks_player ON public.wellbeing_checks (player_id, created_at DESC);

ALTER TABLE public.wellbeing_checks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wellbeing_checks FROM anon, authenticated;
GRANT SELECT ON public.wellbeing_checks TO authenticated;
DROP POLICY IF EXISTS "Mentor, team staff and admins read wellbeing" ON public.wellbeing_checks;
CREATE POLICY "Mentor, team staff and admins read wellbeing" ON public.wellbeing_checks FOR SELECT TO authenticated
  USING (
    public.has_staff_role(ARRAY['admin'])
    OR EXISTS (SELECT 1 FROM public.players p WHERE p.id = player_id AND p.mentor_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.sessions s WHERE s.id = session_id AND s.team_id IS NOT NULL
               AND COALESCE(public.is_team_staff(s.team_id), false))
  );

-- 2. Follow-ups for low scores ------------------------------------------------------------------
ALTER TABLE public.player_alerts DROP CONSTRAINT IF EXISTS player_alerts_kind_check;
ALTER TABLE public.player_alerts ADD CONSTRAINT player_alerts_kind_check
  CHECK (kind IN ('missed_sessions', 'low_wellbeing'));
ALTER TABLE public.player_alerts ADD COLUMN IF NOT EXISTS wellbeing_check_id uuid
  REFERENCES public.wellbeing_checks(id) ON DELETE CASCADE;
ALTER TABLE public.player_alerts ADD COLUMN IF NOT EXISTS wellbeing_score smallint;
CREATE UNIQUE INDEX IF NOT EXISTS player_alerts_one_per_check
  ON public.player_alerts (wellbeing_check_id) WHERE wellbeing_check_id IS NOT NULL;

-- 3. Sending an answer --------------------------------------------------------------------------
-- The player's family, for a session today where the player is checked in (present or late).
CREATE OR REPLACE FUNCTION public.record_wellbeing(p_session_id uuid, p_player_id uuid, p_score integer)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.sessions%ROWTYPE;
  v_check uuid;
BEGIN
  IF NOT public.is_family_of(p_player_id) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF p_score IS NULL OR p_score NOT BETWEEN 1 AND 5 THEN
    RAISE EXCEPTION 'pick 1 to 5' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_session FROM public.sessions WHERE id = p_session_id;
  IF NOT FOUND OR v_session.session_date <> (now() AT TIME ZONE 'Asia/Singapore')::date
     OR NOT EXISTS (SELECT 1 FROM public.session_attendance sa
                    WHERE sa.session_id = p_session_id AND sa.player_id = p_player_id
                      AND sa.status IN ('present', 'late')) THEN
    RAISE EXCEPTION 'check in first' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.wellbeing_checks (player_id, session_id, score, answered_by)
  VALUES (p_player_id, p_session_id, p_score, auth.uid())
  ON CONFLICT (player_id, session_id) DO UPDATE
    SET score = EXCLUDED.score, answered_by = EXCLUDED.answered_by, updated_at = now()
  RETURNING id INTO v_check;

  IF p_score <= 2 THEN
    INSERT INTO public.player_alerts (kind, player_id, team_id, assigned_to, wellbeing_check_id, wellbeing_score, missed_count)
    SELECT 'low_wellbeing', p_player_id, v_session.team_id, COALESCE(pl.mentor_id, t."mainCoachId"), v_check, p_score, 0
    FROM public.players pl
    LEFT JOIN public.teams t ON t.id = v_session.team_id
    WHERE pl.id = p_player_id
    ON CONFLICT (wellbeing_check_id) WHERE wellbeing_check_id IS NOT NULL
      DO UPDATE SET wellbeing_score = EXCLUDED.wellbeing_score
      WHERE public.player_alerts.status = 'open';
    RETURN 'follow_up';
  END IF;
  -- Changed their mind to 3 or more: keep any follow-up (a coach may already be talking to them),
  -- but show the new score.
  UPDATE public.player_alerts SET wellbeing_score = p_score
  WHERE wellbeing_check_id = v_check AND status = 'open';
  RETURN 'ok';
END;
$$;
REVOKE ALL ON FUNCTION public.record_wellbeing(uuid, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_wellbeing(uuid, uuid, integer) TO authenticated;

-- 4. Reading ------------------------------------------------------------------------------------
-- Staff: one player's recent answers (RLS decides which rows they may see).
CREATE OR REPLACE FUNCTION public.player_wellbeing(p_player_id uuid)
RETURNS TABLE (session_date date, team_name text, score smallint, created_at timestamptz)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT s.session_date, COALESCE(t.name, 'Study time'), w.score, w.created_at
  FROM public.wellbeing_checks w
  JOIN public.sessions s ON s.id = w.session_id
  LEFT JOIN public.teams t ON t.id = s.team_id
  WHERE w.player_id = p_player_id
  ORDER BY s.session_date DESC, w.created_at DESC
  LIMIT 12
$$;
REVOKE ALL ON FUNCTION public.player_wellbeing(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.player_wellbeing(uuid) TO authenticated;

-- Family: what they already answered today, so the screen doesn't ask twice.
CREATE OR REPLACE FUNCTION public.my_wellbeing_today()
RETURNS TABLE (player_id uuid, session_id uuid, score smallint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT w.player_id, w.session_id, w.score
  FROM public.wellbeing_checks w
  JOIN public.sessions s ON s.id = w.session_id
  WHERE s.session_date = (now() AT TIME ZONE 'Asia/Singapore')::date
    AND public.is_family_of(w.player_id)
$$;
REVOKE ALL ON FUNCTION public.my_wellbeing_today() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_wellbeing_today() TO authenticated;
