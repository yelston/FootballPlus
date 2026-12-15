-- Phase 0 of the player and parent app plan (signed off by Elston, 15 Dec 2026).
--
-- Creates a private "archive" schema and a frozen copy of the attendance table
-- as it stands today. Nothing is dropped or changed in public.attendance: the
-- live table keeps working exactly as before. The copy is the reference point
-- for the later backfill into the new session-based model and for the
-- reconciliation report that must match before the switchover.
--
-- Not exposed through the API: only the postgres role (dashboard, migrations)
-- can read it. Run this only after the baseline schema dump is committed.

CREATE SCHEMA IF NOT EXISTS archive;

REVOKE ALL ON SCHEMA archive FROM PUBLIC;
REVOKE ALL ON SCHEMA archive FROM anon, authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'archive' AND table_name = 'attendance_snapshot'
  ) THEN
    CREATE TABLE archive.attendance_snapshot AS
      SELECT a.*, now() AS snapshot_taken_at
      FROM public.attendance a;

    COMMENT ON TABLE archive.attendance_snapshot IS
      'Frozen copy of public.attendance taken at the start of the player and parent app work. Read-only reference; do not edit.';
  END IF;
END $$;

REVOKE ALL ON ALL TABLES IN SCHEMA archive FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA archive FROM anon, authenticated;

-- Quick check after running: these two counts must be equal.
-- SELECT (SELECT count(*) FROM public.attendance)       AS live_rows,
--        (SELECT count(*) FROM archive.attendance_snapshot) AS snapshot_rows;
