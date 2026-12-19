#!/bin/bash
# Automatic absences. Run after test_026.sh on the fpt database.
# pg_cron isn't in the local harness, so section 3 of the migration is skipped here.
P="psql -h /tmp/pg -p 5499 -U postgres -d fpt -q -At"
DIR=$(cd "$(dirname "$0")/../.." && pwd)
sed '/^-- 3\. Run it every 10 minutes/,$d' "$DIR/migrations/027_auto_absences.sql" | $P >/dev/null
as(){ $P <<SQL 2>&1 | grep -v '^$' | tail -1
set role authenticated; select set_config('request.jwt.claim.sub','$1',false) \g /dev/null
$2
SQL
}
A=00000000-0000-0000-0000-00000000000a; C=00000000-0000-0000-0000-00000000000c
F=00000000-0000-0000-0000-0000000000ff
U14=11111111-1111-1111-1111-111111111111; U10=22222222-2222-2222-2222-222222222222
TODAY="(now() at time zone 'Asia/Singapore')::date"
PL=$($P -c "select player_id from family_links where family_user_id='$F' and status='confirmed' limit 1")
$P -c "delete from sessions where source='app' and session_date >= $TODAY - 1;"
ROSTER=$($P -c "select count(*) from player_teams where \"teamId\"='$U14'")
OTHER=$($P -c "select count(distinct sa.player_id) from session_attendance sa join sessions s on s.id=sa.session_id where s.team_id='$U14' and s.session_date=$TODAY - 1")
EXP=$((ROSTER-1-OTHER))

# yesterday's session (started by a scan, no planned end): one player in
S1=$($P -c "insert into sessions (team_id, session_date, starts_at, status, checkin_opens_at, checkin_closes_at, source) values ('$U14', $TODAY - 1, now() - interval '1 day', 'open', now() - interval '1 day', (($TODAY)::timestamp at time zone 'Asia/Singapore'), 'app') returning id" | head -1)
$P -c "insert into session_attendance (session_id, player_id, status, method) values ('$S1','$PL','present','qr')"
# today's planned session still running: must not close
S2=$($P -c "insert into sessions (team_id, session_date, starts_at, ends_at, status, source) values ('$U10', $TODAY, now() - interval '30 minutes', now() + interval '1 hour', 'open', 'app') returning id" | head -1)

echo "family blocked (expect not allowed): $(as $F "select close_finished_sessions();")"
echo "coach can run it (count includes older test sessions): $(as $C "select close_finished_sessions();")"
echo "yesterday now closed (expect closed): $($P -c "select status from sessions where id='$S1'")"
echo "auto absents (expect $EXP): $($P -c "select count(*) from session_attendance where session_id='$S1' and status='absent' and method='auto'")"
echo "checked-in player kept (expect present): $($P -c "select status from session_attendance where session_id='$S1' and player_id='$PL'")"
echo "running session untouched (expect open 0): $($P -c "select status||' '||(select count(*) from session_attendance where session_id='$S2') from sessions where id='$S2'")"
echo "second run adds nothing (expect 0): $(as $A "select close_finished_sessions();")"
echo "legacy mirror: same day, no player counted twice (expect 0): $($P -c "select count(*) from (select \"playerId\" from attendance where \"teamId\"='$U14' and date=$TODAY - 1 group by 1 having count(*)>1) x")"
echo "coach confirms (expect 0 newly marked, confirmed): $(as $C "select confirm_session('$S1');") $($P -c "select status from sessions where id='$S1'")"
echo "reconciliation (expect 0): $($P -c 'select count(*) from attendance_reconciliation')"
