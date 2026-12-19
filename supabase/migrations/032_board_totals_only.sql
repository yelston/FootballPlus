-- 032: Board accounts see totals only (Elston, 19 Dec; brief: "staff and board see summaries").
-- Until now every staff account, board included, could read full player rows (medical and
-- contact details), attendance lists, notes and family accounts. is_staff() is what those
-- read rules check, so it now means the people who work with children: admin, coach, staff
-- and volunteer. Board keep their own user record, the monthly report (031, which checks
-- roles itself) and the funding and staff-hours tables their old report used.
-- Nothing is deleted; to undo, re-create is_staff() as in 019.

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_staff_role() = ANY (ARRAY['admin', 'coach', 'staff', 'volunteer']), false)
$$;

COMMENT ON FUNCTION public.is_staff() IS
  'True for staff who work with children (admin, coach, staff, volunteer). Board accounts see totals only (032), so they are not included.';
