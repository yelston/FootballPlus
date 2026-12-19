#!/bin/bash
# Monthly report. Run after test_030.sh on the fpt database.
P="psql -h /tmp/pg -p 5499 -U postgres -d fpt -q -At"
DIR=$(cd "$(dirname "$0")/../.." && pwd)
$P -f "$DIR/migrations/031_monthly_report.sql" >/dev/null 2>&1
as(){ $P <<SQL 2>&1 | grep -v '^$' | tail -1
set role authenticated; select set_config('request.jwt.claim.sub','$1',false) \g /dev/null
$2
SQL
}
A=00000000-0000-0000-0000-00000000000a; B=00000000-0000-0000-0000-00000000000b
C=00000000-0000-0000-0000-00000000000c; F=00000000-0000-0000-0000-0000000000ff
echo "months saved this year (expect >= 11): $($P -c "select count(*) from monthly_reports")"
echo "board reads live month (expect t): $(as $B "select (report_month(current_date)->'totals') is not null;")"
echo "board reads saved (expect t): $(as $B "select count(*)>0 from monthly_reports;")"
echo "coach can't (expect not allowed): $(as $C "select report_month(current_date);")"
echo "coach sees no saved (expect 0): $(as $C "select count(*) from monthly_reports;")"
echo "family can't (expect not allowed): $(as $F "select report_month(current_date);")"
echo "board can't re-save (expect not allowed): $(as $B "select save_monthly_report('2026-03-01');")"
echo "admin re-saves (expect 2026-03-01): $(as $A "select save_monthly_report('2026-03-01');")"
echo "matches source checkins for March (expect t): $($P -c "select (data->'totals'->>'checkins')::int = (select count(*) from session_attendance sa join sessions s on s.id=sa.session_id where s.session_date >= '2026-03-01' and s.session_date < '2026-04-01' and s.type<>'study' and s.status<>'cancelled' and sa.status in ('present','late')) from monthly_reports where month='2026-03-01'")"
echo "no names in report (expect f): $($P -c "select bool_or(data::text ~* (select string_agg(\"firstName\", '|') from players)) from monthly_reports")"
