#!/bin/bash
# Family login, team codes and scanning. Run after test_022.sh on the fpt database.
P="psql -h /tmp/pg -p 5499 -U postgres -d fpt -q -At"
as(){ $P <<SQL 2>&1 | grep -v '^$' | tail -1
set role authenticated; select set_config('request.jwt.claim.sub','$1',false) \g /dev/null
$2
SQL
}
C=00000000-0000-0000-0000-00000000000c; F=00000000-0000-0000-0000-0000000000ff; V=00000000-0000-0000-0000-00000000000d
G=00000000-0000-0000-0000-0000000000ee
U10=22222222-2222-2222-2222-222222222222
$P -c "insert into auth.users (id) values ('$G') on conflict do nothing; delete from checkin_attempts; delete from family_links; delete from family_accounts; delete from sessions where team_id='$U10' and source='app' and session_date=(now() at time zone 'Asia/Singapore')::date;"
CODE=$($P -c "select join_code from teams where id='$U10'")
code(){ $P -c "select checkin_code_for_step(checkin_secret, floor(extract(epoch from now())/interval_seconds)::bigint) from checkin_settings"; }

echo "join with bad code (expect error): $(as $F "select * from join_team('NOPE99','Ana','Lim','2014-03-02','parent','v1');")"
echo "join (expect pending): $(as $F "select team_name||' '||status from join_team(lower('$CODE'),'Ana','Lim','2014-03-02','parent','v1','Lim family');")"
echo "join again is idempotent (expect 1 link): $(as $F "select count(*) from join_team('$CODE','ana ','LIM','2014-03-02','parent','v1') ; select count(*) from family_links;")"
LINK=$($P -c "select id from family_links limit 1")
echo "my_players before confirm (expect 0): $(as $F "select count(*) from my_players();")"
echo "scan before confirm (expect not_allowed): $(as $F "select result from check_in('$(code)', gen_random_uuid());")"
echo "coach of other team reviews (expect error): $(as $C "select review_family_link('$LINK','confirm');")"
echo "family reviews itself (expect error): $(as $F "select review_family_link('$LINK','confirm');")"
PL=$(as $V "select review_family_link('$LINK','confirm');")
echo "team volunteer confirms as new player: $PL rostered=$($P -c "select count(*) from player_teams where \"playerId\"='$PL' and \"teamId\"='$U10'")"
echo "my_players after confirm: $(as $F "select first_name||' '||last_name||' '||array_to_string(team_names,',') from my_players();")"
echo "bad code (expect bad_code): $(as $F "select result from check_in('AAAAAAAA','$PL');")"
echo "scan (expect ok, creates session): $(as $F "select result||' '||team_name||' '||checkin_status from check_in('$(code)','$PL');")"
echo "auto session: $($P -c "select status||' created_by='||coalesce(created_by::text,'null')||' closes='||to_char(checkin_closes_at at time zone 'Asia/Singapore','HH24:MI') from sessions where team_id='$U10' and source='app' and session_date=(now() at time zone 'Asia/Singapore')::date")"
echo "scan again (expect duplicate): $(as $F "select result from check_in('$(code)','$PL');")"
echo "lowercase and spaced code works (expect duplicate): $(as $F "select result from check_in(lower(substr('$(code)',1,4)||' '||substr('$(code)',5)),'$PL');")"
echo "mirrored to old attendance: $($P -c "select status||' pts='||points||' by='||\"updatedByUserId\" from attendance where \"playerId\"='$PL'")"
echo "other family scans this child (expect not_allowed): $(as $G "select result from check_in('$(code)','$PL');")"
echo "family reads players (expect error or 0): $(as $F "select count(*) from players;")"
echo "family reads sessions (expect error or 0): $(as $F "select count(*) from sessions;")"
echo "family reads own links: $(as $F "select count(*) from family_links;") other family: $(as $G "select count(*) from family_links;")"
echo "family reads PIN hash (expect error): $(as $F "select parent_pin_hash from family_accounts;")"
echo "coach sees pending/confirmed links for own team only: C=$(as $C "select count(*) from family_links;") V=$(as $V "select count(*) from family_links;")"
echo "family changes join code (expect error): $(as $F "select new_join_code('$U10');")"
echo "volunteer changes join code: $(as $V "select new_join_code('$U10') <> '$CODE';")"
for i in $(seq 1 10); do as $G "select 1 from check_in('ZZZZZZZZ','$PL');" >/dev/null; done
echo "after 10 wrong tries (expect rate_limited): $(as $G "select result from check_in('$(code)','$PL');")"
echo "previous code accepted in first 2 min only: $($P -c "select case when extract(epoch from now())::bigint % interval_seconds <= 120 then 'grace now' else 'no grace now' end from checkin_settings")"
echo "reconciliation (expect 0): $($P -c 'select count(*) from attendance_reconciliation')"
S=$($P -c "select id from sessions where team_id='$U10' and source='app' and session_date=(now() at time zone 'Asia/Singapore')::date")
$P -c "update sessions set starts_at=now()-interval '20 minutes', checkin_opens_at=now()-interval '50 minutes' where id='$S'; delete from session_attendance where session_id='$S';"
echo "scan 20 min after start (expect late): $(as $F "select result||' '||checkin_status from check_in('$(code)','$PL');")"
$P -c "update session_attendance set status='absent', checked_in_at=null where session_id='$S';"
echo "marked absent, then scans (expect ok late): $(as $F "select result||' '||checkin_status from check_in('$(code)','$PL');") old table: $($P -c "select status||':'||points from attendance where \"playerId\"='$PL'")"
$P -c "update sessions set ends_at=now()-interval '1 minute', checkin_closes_at=now()-interval '1 minute', starts_at=now()-interval '2 hours', checkin_opens_at=now()-interval '3 hours' where id='$S';"
echo "after the session ended (expect outside_window): $(as $F "select result from check_in('$(code)','$PL');")"
echo "reconciliation (expect 0): $($P -c 'select count(*) from attendance_reconciliation')"
