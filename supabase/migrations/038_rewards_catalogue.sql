-- 038 Rewards catalogue (Phase 2). Additive.
-- DECIDED 20 Dec (Elston): players SPEND points on rewards; the balance goes down, the lifetime total stays.
-- Flow: a family (or staff, for a player) asks for a reward -> points are held -> staff approve and hand it
-- over, or decline (points come back). A family can cancel while it's still waiting.
-- Balance = earlier points + points earned - points held or spent.

CREATE TABLE IF NOT EXISTS public.rewards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 80),
  description text CHECK (length(description) <= 300),
  sponsor text CHECK (length(sponsor) <= 80),
  cost integer NOT NULL CHECK (cost BETWEEN 1 AND 1000000),
  stock integer CHECK (stock IS NULL OR stock >= 0),   -- NULL = no limit
  active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.reward_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reward_id uuid NOT NULL REFERENCES public.rewards(id) ON DELETE RESTRICT,
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  cost integer NOT NULL,                                -- what it cost when asked for
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'approved', 'given', 'declined', 'cancelled')),
  requested_by uuid,                                    -- family login or staff
  note text CHECK (length(note) <= 200),
  decided_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  decided_at timestamptz,
  given_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reward_requests_player ON public.reward_requests (player_id, status);
CREATE INDEX IF NOT EXISTS reward_requests_status ON public.reward_requests (status, created_at);

ALTER TABLE public.rewards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reward_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rewards, public.reward_requests FROM anon, authenticated;
GRANT SELECT ON public.rewards, public.reward_requests TO authenticated;
DROP POLICY IF EXISTS "Signed-in users read rewards" ON public.rewards;
CREATE POLICY "Signed-in users read rewards" ON public.rewards FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Staff read reward requests" ON public.reward_requests;
CREATE POLICY "Staff read reward requests" ON public.reward_requests FOR SELECT TO authenticated USING (public.is_staff());

-- Who looks after the catalogue and requests: admins and staff.
CREATE OR REPLACE FUNCTION public.can_manage_rewards()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$ SELECT public.has_staff_role(ARRAY['admin', 'staff']) $$;
REVOKE ALL ON FUNCTION public.can_manage_rewards() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_rewards() TO authenticated;

-- The player's own family, or staff.
CREATE OR REPLACE FUNCTION public.can_see_player_points(p_player_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_staff() OR EXISTS (
    SELECT 1 FROM public.family_links fl
    WHERE fl.family_user_id = auth.uid() AND fl.status = 'confirmed' AND fl.player_id = p_player_id)
$$;
REVOKE ALL ON FUNCTION public.can_see_player_points(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_see_player_points(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.points_spent(p_player_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(sum(cost), 0)::integer FROM public.reward_requests
  WHERE player_id = p_player_id AND status IN ('requested', 'approved', 'given')
$$;
REVOKE ALL ON FUNCTION public.points_spent(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.points_balance(p_player_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.earlier_points(p_player_id)
       + COALESCE((SELECT sum(points) FROM public.point_awards WHERE player_id = p_player_id), 0)::integer
       - public.points_spent(p_player_id)
$$;
REVOKE ALL ON FUNCTION public.points_balance(uuid) FROM PUBLIC, anon, authenticated;

-- player_points (036) now also says what's been spent and what's left.
CREATE OR REPLACE FUNCTION public.player_points(p_player_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE WHEN public.can_see_player_points(p_player_id)
  THEN jsonb_build_object(
    'earlier', public.earlier_points(p_player_id),
    'earned', COALESCE((SELECT sum(points) FROM public.point_awards WHERE player_id = p_player_id), 0),
    'total', public.earlier_points(p_player_id)
             + COALESCE((SELECT sum(points) FROM public.point_awards WHERE player_id = p_player_id), 0),
    'spent', public.points_spent(p_player_id),
    'balance', public.points_balance(p_player_id),
    'recent', COALESCE((
      SELECT jsonb_agg(x ORDER BY x.created_at DESC) FROM (
        SELECT a.id, a.rule_key, r.label, a.points, a.note, a.awarded_on, a.created_at, r.kind,
               (r.kind = 'given' AND (a.awarded_by = auth.uid() OR public.has_staff_role(ARRAY['admin']))) AS can_remove
        FROM public.point_awards a JOIN public.point_rules r ON r.key = a.rule_key
        WHERE a.player_id = p_player_id
        ORDER BY a.created_at DESC LIMIT 30) x), '[]'::jsonb))
  END
$$;

-- Catalogue: add (p_reward_id NULL) or change a reward. Switch off with p_active = false.
CREATE OR REPLACE FUNCTION public.save_reward(p_title text, p_description text, p_sponsor text, p_cost integer,
                                              p_stock integer, p_active boolean DEFAULT true, p_reward_id uuid DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF NOT public.can_manage_rewards() THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(btrim(p_title), '') = '' OR p_cost IS NULL OR p_cost < 1 OR (p_stock IS NOT NULL AND p_stock < 0) THEN
    RAISE EXCEPTION 'give the reward a name and a cost of at least 1 point' USING ERRCODE = '22023';
  END IF;
  IF p_reward_id IS NULL THEN
    INSERT INTO public.rewards (title, description, sponsor, cost, stock, active, created_by)
    VALUES (btrim(p_title), NULLIF(btrim(p_description), ''), NULLIF(btrim(p_sponsor), ''), p_cost, p_stock,
            COALESCE(p_active, true), auth.uid())
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.rewards
    SET title = btrim(p_title), description = NULLIF(btrim(p_description), ''), sponsor = NULLIF(btrim(p_sponsor), ''),
        cost = p_cost, stock = p_stock, active = COALESCE(p_active, true), updated_at = now()
    WHERE id = p_reward_id RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'reward not found' USING ERRCODE = '22023'; END IF;
  END IF;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.save_reward(text, text, text, integer, integer, boolean, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_reward(text, text, text, integer, integer, boolean, uuid) TO authenticated;

-- Ask for a reward for a player. Holds the points and one from stock.
CREATE OR REPLACE FUNCTION public.request_reward(p_reward_id uuid, p_player_id uuid, p_note text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.rewards%ROWTYPE;
  v_id uuid;
BEGIN
  IF NOT public.can_see_player_points(p_player_id) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  -- Lock the player's row so two quick taps can't spend the same points twice.
  PERFORM 1 FROM public.players WHERE id = p_player_id FOR UPDATE;
  SELECT * INTO r FROM public.rewards WHERE id = p_reward_id FOR UPDATE;
  IF NOT FOUND OR NOT r.active THEN
    RAISE EXCEPTION 'this reward isn''t available' USING ERRCODE = '22023';
  END IF;
  IF r.stock IS NOT NULL AND r.stock < 1 THEN
    RAISE EXCEPTION 'none left' USING ERRCODE = '22023';
  END IF;
  IF public.points_balance(p_player_id) < r.cost THEN
    RAISE EXCEPTION 'not enough points' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.reward_requests (reward_id, player_id, cost, requested_by, note)
  VALUES (r.id, p_player_id, r.cost, auth.uid(), NULLIF(left(btrim(p_note), 200), ''))
  RETURNING id INTO v_id;
  IF r.stock IS NOT NULL THEN
    UPDATE public.rewards SET stock = stock - 1 WHERE id = r.id;
  END IF;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.request_reward(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_reward(uuid, uuid, text) TO authenticated;

-- Move a request on. Staff: approve, given, decline. The family (or staff): cancel while still waiting.
-- Declined and cancelled requests give the points and the stock back.
CREATE OR REPLACE FUNCTION public.update_reward_request(p_request_id uuid, p_status text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  q public.reward_requests%ROWTYPE;
  v_staff boolean := public.can_manage_rewards();
BEGIN
  SELECT * INTO q FROM public.reward_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not found' USING ERRCODE = '22023'; END IF;

  IF p_status = 'cancelled' THEN
    IF q.status <> 'requested' OR NOT (v_staff OR (public.can_see_player_points(q.player_id) AND NOT public.is_staff())) THEN
      RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
    END IF;
  ELSIF p_status IN ('approved', 'declined') THEN
    IF NOT v_staff OR q.status <> 'requested' THEN RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501'; END IF;
  ELSIF p_status = 'given' THEN
    IF NOT v_staff OR q.status NOT IN ('requested', 'approved') THEN RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501'; END IF;
  ELSE
    RAISE EXCEPTION 'unknown status' USING ERRCODE = '22023';
  END IF;

  UPDATE public.reward_requests
  SET status = p_status,
      decided_by = CASE WHEN v_staff THEN auth.uid() ELSE decided_by END,
      decided_at = CASE WHEN p_status IN ('approved', 'declined') OR (p_status = 'given' AND decided_at IS NULL)
                        THEN now() ELSE decided_at END,
      given_at = CASE WHEN p_status = 'given' THEN now() ELSE given_at END
  WHERE id = q.id;
  IF p_status IN ('declined', 'cancelled') THEN
    UPDATE public.rewards SET stock = stock + 1 WHERE id = q.reward_id AND stock IS NOT NULL;
  END IF;
  RETURN p_status;
END;
$$;
REVOKE ALL ON FUNCTION public.update_reward_request(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_reward_request(uuid, text) TO authenticated;

-- Requests with names. Staff see all; a family sees only their own children's.
CREATE OR REPLACE FUNCTION public.reward_requests_list(p_player_id uuid DEFAULT NULL)
RETURNS TABLE (id uuid, reward_id uuid, reward_title text, player_id uuid, player_name text, cost integer,
               status text, note text, created_at timestamptz, given_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT q.id, q.reward_id, r.title, q.player_id,
         COALESCE(p."preferredName", p."firstName") || ' ' || p."lastName", q.cost, q.status, q.note, q.created_at,
         q.given_at
  FROM public.reward_requests q
  JOIN public.rewards r ON r.id = q.reward_id
  JOIN public.players p ON p.id = q.player_id
  WHERE (p_player_id IS NULL OR q.player_id = p_player_id)
    AND (public.is_staff() OR public.can_see_player_points(q.player_id))
  ORDER BY (q.status IN ('requested', 'approved')) DESC, q.created_at DESC
  LIMIT 200
$$;
REVOKE ALL ON FUNCTION public.reward_requests_list(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reward_requests_list(uuid) TO authenticated;
