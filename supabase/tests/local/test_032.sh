#!/bin/bash
# Board sees totals only. Run after test_031.sh on the fpt database.
P="psql -h /tmp/pg -p 5499 -U postgres -d fpt -q -At"
DIR=$(cd "$(dirname "$0")/../.." && pwd)
$P -f "$DIR/migrations/032_board_totals_only.sql" >/dev/null
as(){ $P <<SQL 2>&1 | grep -v '^$' | tail -1
set role authenticated; select set_config('request.jwt.claim.sub','$1',false) \g /dev/null
$2
SQL
}
A=00000000-0000-0000-0000-00000000000a; B=00000000-0000-0000-0000-00000000000b
C=00000000-0000-0000-0000-00000000000c; V=00000000-0000-0000-0000-00000000000d
for t in players attendance session_attendance player_teams player_notes family_accounts; do
  echo "board reads $t (expect 0): $(as $B "select count(*) from $t;")"
done
echo "board reads own user record (expect 1): $(as $B "select count(*) from users;")"
echo "board reads monthly report (expect t): $(as $B "select count(*)>0 from monthly_reports;")"
echo "board live month (expect t): $(as $B "select report_month(current_date) is not null;")"
echo "admin still reads players (expect t): $(as $A "select count(*)>0 from players;")"
echo "coach still reads players (expect t): $(as $C "select count(*)>0 from players;")"
echo "volunteer still reads players (expect t): $(as $V "select count(*)>0 from players;")"
echo "coach still reads attendance (expect t): $(as $C "select count(*)>0 from session_attendance;")"
