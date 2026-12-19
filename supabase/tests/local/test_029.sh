#!/bin/bash
# Champions flag and mentors. Run after test_028.sh on the fpt database.
P="psql -h /tmp/pg -p 5499 -U postgres -d fpt -q -At"
DIR=$(cd "$(dirname "$0")/../.." && pwd)
$P -f "$DIR/migrations/029_champions.sql" >/dev/null
as(){ $P <<SQL 2>&1 | grep -v '^$' | tail -1
set role authenticated; select set_config('request.jwt.claim.sub','$1',false) \g /dev/null
$2
SQL
}
A=00000000-0000-0000-0000-00000000000a; B=00000000-0000-0000-0000-00000000000b
C=00000000-0000-0000-0000-00000000000c; V=00000000-0000-0000-0000-00000000000d
F=00000000-0000-0000-0000-0000000000ff
U14=11111111-1111-1111-1111-111111111111
$P -c "delete from player_champions"
PL=$($P -c "select \"playerId\" from player_teams where \"teamId\"='$U14' order by \"playerId\" limit 1")
echo "coach cannot set (expect not allowed): $(as $C "select set_champion('$PL', true, '$V', current_date);")"
echo "admin sets, volunteer as mentor (expect ok): $(as $A "select set_champion('$PL', true, '$V', current_date); select 'ok';")"
echo "admin sees (expect 1): $(as $A "select count(*) from player_champions;")"
echo "mentor sees own mentee (expect 1): $(as $V "select count(*) from player_champions;")"
echo "coach sees nothing (expect 0): $(as $C "select count(*) from player_champions;")"
echo "board sees nothing (expect 0): $(as $B "select count(*) from player_champions;")"
echo "family sees nothing (expect 0): $(as $F "select count(*) from player_champions;")"
echo "no direct write (expect denied): $(as $A "insert into player_champions (player_id) values ('$PL');")"
echo "no direct alert write (expect denied): $(as $A "update player_alerts set status='done';")"
# follow-up goes to the Champion's mentor, ahead of players.mentor_id and the coach
$P -c "update players set mentor_id='$A' where id='$PL'; delete from player_alerts; update session_attendance sa set status='absent', method='auto' from sessions s where s.id=sa.session_id and s.source='app' and sa.player_id='$PL' and sa.status='excused'"
echo "follow-up to Champion mentor (expect t): $(as $A "select check_missed_sessions();" >/dev/null; $P -c "select bool_and(assigned_to='$V') from player_alerts where player_id='$PL'")"
echo "mentor sees the follow-up (expect 1): $(as $V "select count(*) from player_alerts;")"
echo "changing mentor moves open follow-up (expect t): $(as $A "select set_champion('$PL', true, '$C', current_date);" >/dev/null; $P -c "select bool_and(assigned_to='$C') from player_alerts where player_id='$PL'")"
echo "turning off keeps the row with an end date (expect f t): $(as $A "select set_champion('$PL', false, '$C', current_date);" >/dev/null; $P -c "select active||' '||(ended_on is not null) from player_champions")"
echo "ex-mentor no longer gets new follow-ups (expect t): $($P -c "delete from player_alerts"; as $A "select check_missed_sessions();" >/dev/null; $P -c "select bool_and(assigned_to='$A') from player_alerts where player_id='$PL'")"
echo "back on clears the end date (expect t t): $(as $A "select set_champion('$PL', true, '$V', null);" >/dev/null; $P -c "select active||' '||(ended_on is null) from player_champions")"
echo "bad mentor id (expect error): $(as $A "select set_champion('$PL', true, gen_random_uuid(), null);")"
$P -c "update players set mentor_id=null; delete from player_alerts; delete from player_champions"
echo "reconciliation (expect 0): $($P -c 'select count(*) from attendance_reconciliation')"
