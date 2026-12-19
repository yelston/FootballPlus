#!/bin/bash
# Check in for a chosen team. Run after test_023.sh (and 024) on the fpt database.
P="psql -h /tmp/pg -p 5499 -U postgres -d fpt -q -At"
as(){ $P <<SQL 2>&1 | grep -v '^$' | tail -1
set role authenticated; select set_config('request.jwt.claim.sub','$1',false) \g /dev/null
$2
SQL
}
F=00000000-0000-0000-0000-0000000000ff; G=00000000-0000-0000-0000-0000000000ee
U14=11111111-1111-1111-1111-111111111111; U10=22222222-2222-2222-2222-222222222222
PL=$($P -c "select player_id from family_links where family_user_id='$F' and status='confirmed' limit 1")
TODAY="(now() at time zone 'Asia/Singapore')::date"
$P -c "insert into player_teams (\"playerId\",\"teamId\") select '$PL','$U14' where not exists (select 1 from player_teams where \"playerId\"='$PL' and \"teamId\"='$U14');
delete from checkin_attempts; delete from sessions where source='app' and session_date=$TODAY;"
code(){ $P -c "select checkin_code_for_step(checkin_secret, floor(extract(epoch from now())/interval_seconds)::bigint) from checkin_settings"; }

echo "my_player_teams (expect U10,U14): $(as $F "select string_agg(team_name, ',' order by team_name) from my_player_teams();")"
echo "other login sees none (expect 0): $(as $G "select count(*) from my_player_teams();")"
echo "anon blocked (expect error): $($P -c "set role anon; select * from my_player_teams();" 2>&1 | tail -1)"
echo "team not theirs (expect no_team): $(as $F "select result from check_in_team('$(code)','$PL',gen_random_uuid());")"
echo "bad code (expect bad_code): $(as $F "select result from check_in_team('AAAAAAAA','$PL','$U14');")"
echo "scan for U14 (expect ok U14 present): $(as $F "select result||' '||team_name||' '||checkin_status from check_in_team('$(code)','$PL','$U14');")"
echo "sessions today (expect U14 only): $($P -c "select string_agg(t.name, ',') from sessions s join teams t on t.id=s.team_id where s.source='app' and s.session_date=$TODAY")"
echo "scan U14 again (expect duplicate): $(as $F "select result from check_in_team('$(code)','$PL','$U14');")"
echo "scan for U10 too (expect ok U10): $(as $F "select result||' '||team_name from check_in_team('$(code)','$PL','$U10');")"
echo "old attendance mirrored (expect 2): $($P -c "select count(*) from attendance where \"playerId\"='$PL' and date=$TODAY and status='attended'" 2>&1)"
$P -c "update sessions set starts_at=now()-interval '2 hours', checkin_opens_at=now()-interval '2 hours', ends_at=now()-interval '1 minute', checkin_closes_at=now()-interval '1 minute' where team_id='$U10' and source='app' and session_date=$TODAY"
echo "coach session ended (expect outside_window): $(as $F "select result from check_in_team('$(code)','$PL','$U10');")"
echo "not-linked player (expect not_allowed): $(as $G "select result from check_in_team('$(code)','$PL','$U14');")"
echo "reconciliation (expect 0): $($P -c "select count(*) from attendance_reconciliation" 2>&1)"
