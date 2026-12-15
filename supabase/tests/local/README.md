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
