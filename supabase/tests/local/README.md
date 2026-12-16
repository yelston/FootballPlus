# Local database checks

Builds a throwaway Postgres copy of the live schema (no real data) and checks who can read what.

```bash
# needs a local Postgres 16 on socket /tmp/pg, port 5499
createdb -h /tmp/pg -p 5499 -U postgres fpt
psql -h /tmp/pg -p 5499 -U postgres -d fpt -f supabase/tests/local/stubs.sql      # Supabase roles, auth.uid(), storage stand-ins
psql -h /tmp/pg -p 5499 -U postgres -d fpt -f supabase/baseline/2026-12-15_live_schema.sql
psql -h /tmp/pg -p 5499 -U postgres -d fpt -f supabase/migrations/018_archive_schema_and_attendance_snapshot.sql
psql -h /tmp/pg -p 5499 -U postgres -d fpt -f supabase/migrations/019_lock_down_data_access.sql
psql -h /tmp/pg -p 5499 -U postgres -d fpt -f supabase/tests/local/test_019.sql  # seed test accounts
bash supabase/tests/local/run_test.sh
```

Expected after 019: staff roles read players and the teams log; only admins read staff_costing;
admins and board read staff_timesheet; a signed-in account with no staff record (a future family
login) reads nothing; signed-out (anon) gets "permission denied"; nobody can insert their own
public.users row or TRUNCATE.

## 020: sessions and check-in

After 020 (and some legacy attendance rows), `bash supabase/tests/local/test_020.sh` checks that inserts, updates,
date moves and deletes on the old attendance table are mirrored into session_attendance, that the reconciliation
view is empty, that coaches and volunteers can only record check-ins for teams they're listed on, that board can
read but not write, that a non-staff login sees nothing, and that nobody can read session_secrets directly.
The test_020 script expects teams U14 (coach C) and U10 (volunteer V); see the seed in the PR description.
