#!/bin/bash
# Check-in v2 helpers. Run after test_025.sh on the fpt database.
P="psql -h /tmp/pg -p 5499 -U postgres -d fpt -q -At"
as(){ $P <<SQL 2>&1 | grep -v '^$' | tail -1
set role authenticated; select set_config('request.jwt.claim.sub','$1',false) \g /dev/null
$2
SQL
}
A=00000000-0000-0000-0000-00000000000a; B=00000000-0000-0000-0000-00000000000b
C=00000000-0000-0000-0000-00000000000c; V=00000000-0000-0000-0000-00000000000d
F=00000000-0000-0000-0000-0000000000ff
U14=11111111-1111-1111-1111-111111111111; U10=22222222-2222-2222-2222-222222222222
TODAY="(now() at time zone 'Asia/Singapore')::date"
PL=$($P -c "select player_id from family_links where family_user_id='$F' and status='confirmed' limit 1")
$P -c "delete from sessions where source='app' and session_date=$TODAY;"

echo "my_teams_today before (expect U10:0,U14:0): $(as $F "select string_agg(team_name||':'||checked_in_today, ',' order by team_name) from my_teams_today();")"
echo "coach checks in on a team they don't coach, U10 (expect present): $(as $C "select checkin_status from staff_check_in('$U10','$PL');")"
echo "session started by coach: $($P -c "select count(*)||' created_by_coach='||bool_and(created_by='$C') from sessions where team_id='$U10' and source='app' and session_date=$TODAY")"
echo "again is idempotent (expect present, 1 row): $(as $C "select checkin_status from staff_check_in('$U10','$PL');") $($P -c "select count(*) from session_attendance sa join sessions s on s.id=sa.session_id where s.team_id='$U10' and s.session_date=$TODAY")"
echo "method/recorded_by: $($P -c "select method||' '||(recorded_by='$C') from session_attendance sa join sessions s on s.id=sa.session_id where s.team_id='$U10' and s.session_date=$TODAY")"
echo "my_teams_today after (expect U10:1): $(as $F "select string_agg(team_name||':'||checked_in_today, ',' order by team_name) from my_teams_today();")"
echo "volunteer on U10 can undo (expect 1): $(as $V "select staff_undo_check_in('$U10','$PL');")"
echo "volunteer on U14 only own teams (expect error): $(as $V "select * from staff_check_in('$U14','$PL');")"
echo "board blocked (expect error): $(as $B "select * from staff_check_in('$U10','$PL');")"
echo "family blocked (expect not allowed): $(as $F "select * from staff_check_in('$U10','$PL');")"
echo "player not on team (expect error): $(as $A "select * from staff_check_in('$U10',gen_random_uuid());")"
echo "admin checks in U14 (expect present): $(as $A "select checkin_status from staff_check_in('$U14','$PL');")"
echo "old table mirrored (expect 1 attended): $($P -c "select count(*) from attendance where \"playerId\"='$PL' and date=$TODAY and status='attended'")"
echo "anon blocked (expect error): $($P -c "set role anon; select * from my_teams_today();" 2>&1 | tail -1)"
echo "reconciliation (expect 0): $($P -c 'select count(*) from attendance_reconciliation')"
echo "family undo blocked (expect ERROR not allowed): $($P -c "set role authenticated; select set_config('request.jwt.claim.sub','$F',false); select staff_undo_check_in('$U14','$PL');" 2>&1 | grep -m1 ERROR)"
