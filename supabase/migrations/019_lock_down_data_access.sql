-- Phase 0: lock down who can read what, BEFORE any family gets a login.
--
-- Today every signed-in account can read every player (medical notes included),
-- attendance, player notes and staff costs, and the anon (not signed in) role
-- holds full table privileges, with RLS as the only guard. That is safe only
-- while every account is a staff member. Families will sign in soon, so access
-- is now tied to having a staff record in public.users.
--
-- Backward compatible: every staff role keeps what it uses today in the current
-- app, with three deliberate changes decided by Elston on 14 Dec 2026:
--   * staff_costing is admin-only (was readable by any signed-in account)
--   * staff_timesheet and staff_weekly_metrics are admin and board only
--   * signed-in accounts can no longer create their own public.users row
--     (staff accounts are created by admins through the service-role API)
--
-- Finer rules (coaches see only their own teams; medical fields for coaches and
-- admins only; family access to their own children) come with the household
-- tables in Phase 1, built on the helpers below.

-- 1. Helpers --------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.current_staff_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.users WHERE id = auth.uid()
$$;

COMMENT ON FUNCTION public.current_staff_role() IS
  'Staff role of the signed-in user (admin, board, coach, staff, volunteer), or NULL for anyone without a staff record, such as family logins.';

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.current_staff_role() IS NOT NULL
$$;

CREATE OR REPLACE FUNCTION public.has_staff_role(roles text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_staff_role() = ANY (roles), false)
$$;

REVOKE ALL ON FUNCTION public.current_staff_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_staff() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.has_staff_role(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_staff_role() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_staff() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_staff_role(text[]) TO authenticated, service_role;

-- 2. Core tables: readable by staff only (was: any signed-in account) --------

DROP POLICY IF EXISTS "All authenticated users can view players" ON public.players;
DROP POLICY IF EXISTS "Staff can view players" ON public.players;
CREATE POLICY "Staff can view players" ON public.players
  FOR SELECT TO authenticated USING (public.is_staff());

DROP POLICY IF EXISTS "All authenticated users can view attendance" ON public.attendance;
DROP POLICY IF EXISTS "Staff can view attendance" ON public.attendance;
CREATE POLICY "Staff can view attendance" ON public.attendance
  FOR SELECT TO authenticated USING (public.is_staff());

DROP POLICY IF EXISTS "All authenticated users can view player_teams" ON public.player_teams;
DROP POLICY IF EXISTS "Staff can view player_teams" ON public.player_teams;
CREATE POLICY "Staff can view player_teams" ON public.player_teams
  FOR SELECT TO authenticated USING (public.is_staff());

DROP POLICY IF EXISTS "All authenticated users can view teams" ON public.teams;
DROP POLICY IF EXISTS "Staff can view teams" ON public.teams;
CREATE POLICY "Staff can view teams" ON public.teams
  FOR SELECT TO authenticated USING (public.is_staff());

DROP POLICY IF EXISTS "All authenticated users can view positions" ON public.positions;
DROP POLICY IF EXISTS "Staff can view positions" ON public.positions;
CREATE POLICY "Staff can view positions" ON public.positions
  FOR SELECT TO authenticated USING (public.is_staff());

DROP POLICY IF EXISTS "All authenticated users can view houses" ON public.houses;
DROP POLICY IF EXISTS "Staff can view houses" ON public.houses;
CREATE POLICY "Staff can view houses" ON public.houses
  FOR SELECT TO authenticated USING (public.is_staff());

-- 3. Player notes: staff only (was: any signed-in account could read, edit, delete)

DROP POLICY IF EXISTS "Authenticated users can read player notes" ON public.player_notes;
DROP POLICY IF EXISTS "Authenticated users can insert player notes" ON public.player_notes;
DROP POLICY IF EXISTS "Authenticated users can update player notes" ON public.player_notes;
DROP POLICY IF EXISTS "Authenticated users can delete player notes" ON public.player_notes;
DROP POLICY IF EXISTS "Staff can manage player notes" ON public.player_notes;
CREATE POLICY "Staff can manage player notes" ON public.player_notes
  FOR ALL TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());

-- 4. Teams log: staff only (was: readable by anyone, even signed out) --------

DROP POLICY IF EXISTS teams_log_select ON public.teams_log;
DROP POLICY IF EXISTS teams_log_insert ON public.teams_log;
DROP POLICY IF EXISTS teams_log_update ON public.teams_log;
DROP POLICY IF EXISTS teams_log_delete ON public.teams_log;
DROP POLICY IF EXISTS "Staff can manage teams log" ON public.teams_log;
CREATE POLICY "Staff can manage teams log" ON public.teams_log
  FOR ALL TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());

-- 5. Coaching documents and literacy sessions: staff can read ---------------

DROP POLICY IF EXISTS coaching_documents_select ON public.coaching_documents;
CREATE POLICY coaching_documents_select ON public.coaching_documents
  FOR SELECT TO authenticated USING (public.is_staff());

DROP POLICY IF EXISTS literacy_sessions_select ON public.literacy_sessions;
CREATE POLICY literacy_sessions_select ON public.literacy_sessions
  FOR SELECT TO authenticated USING (public.is_staff());

DROP POLICY IF EXISTS coaching_documents_storage_select ON storage.objects;
CREATE POLICY coaching_documents_storage_select ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'coaching-documents' AND public.is_staff());

-- 6. Staff costs and hours (decided 14 Dec 2026) ----------------------------

-- Staff costs: admins only. The existing admin policy stays.
DROP POLICY IF EXISTS "All authenticated users can read staff_costing" ON public.staff_costing;

-- Timesheet hours feed the board's reporting page: admins and board can read.
DROP POLICY IF EXISTS "All authenticated users can read staff_timesheet" ON public.staff_timesheet;
DROP POLICY IF EXISTS "Admins and board can read staff_timesheet" ON public.staff_timesheet;
CREATE POLICY "Admins and board can read staff_timesheet" ON public.staff_timesheet
  FOR SELECT TO authenticated USING (public.has_staff_role(ARRAY['admin', 'board']));

DROP POLICY IF EXISTS "Authenticated read" ON public.staff_weekly_metrics;
DROP POLICY IF EXISTS "Admins and board can read staff_weekly_metrics" ON public.staff_weekly_metrics;
CREATE POLICY "Admins and board can read staff_weekly_metrics" ON public.staff_weekly_metrics
  FOR SELECT TO authenticated USING (public.has_staff_role(ARRAY['admin', 'board']));

-- 7. Staff records: no self-service creation --------------------------------
-- Admins create staff through /api/users/create with the service role, which
-- bypasses RLS. This policy let any signed-in account insert its own row with
-- any role, including admin.
DROP POLICY IF EXISTS "Users can insert own record" ON public.users;

-- 8. Table privileges --------------------------------------------------------
-- The signed-out (anon) role never reads tables directly in this app.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM anon;
-- TRUNCATE ignores RLS; nobody outside the service role needs it.
REVOKE TRUNCATE, TRIGGER, REFERENCES ON ALL TABLES IN SCHEMA public FROM authenticated;
