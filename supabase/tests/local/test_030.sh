#!/bin/bash
# Champions study time. Run after test_029.sh on the fpt database.
P="psql -h /tmp/pg -p 5499 -U postgres -d fpt -q -At"
DIR=$(cd "$(dirname "$0")/../.." && pwd)
$P -f "$DIR/migrations/030_champions_study_time.sql" >/dev/null
as(){ $P <<SQL 2>&1 | grep -v '^$' | tail -1
set role authenticated; select set_config('request.jwt.claim.sub','$1',false) \g /dev/null
$2
SQL
}
A=00000000-0000-0000-0000-00000000000a; C=00000000-0000-0000-0000-00000000000c
V=00000000-0000-0000-0000-00000000000d; F=00000000-0000-0000-0000-0000000000ff
G=00000000-0000-0000-0000-0000000000ee
TODAY="(now() at time zone 'Asia/Singapore')::date"
code(){ $P -c "select checkin_code_for_step(checkin_secret, floor(extract(epoch from now())/interval_seconds)::bigint) from checkin_settings"; }
$P -c "delete from player_champions; delete from player_alerts; delete from checkin_attempts; delete from sessions where type='study'"
PL=$($P -c "select player_id from family_links where family_user_id='$F' and status='confirmed' limit 1")
OTHER=$($P -c "select id from players where id<>'$PL' order by id limit 1")
LEG0=$($P -c "select count(*) from attendance")
as $A "select set_champion('$PL', true, '$V', current_date); select set_champion('$OTHER', true, '$V', null);" >/dev/null
echo "no study option before it starts (expect 0): $(as $F "select count(*) from my_study_today();")"
echo "scan before it starts (expect outside_window): $(as $F "select result from check_in_study('$(code)','$PL');")"
echo "coach can't start (expect not allowed): $(as $C "select start_study_time();")"
echo "mentor starts (expect t): $(as $V "select start_study_time() is not null;")"
echo "starting twice reuses it (expect 1): $(as $A "select start_study_time();" >/dev/null; $P -c "select count(*) from sessions where type='study' and session_date=$TODAY")"
echo "family sees study option (expect 1): $(as $F "select count(*) from my_study_today();")"
echo "other family sees none (expect 0): $(as $G "select count(*) from my_study_today();")"
echo "bad code (expect bad_code): $(as $F "select result from check_in_study('AAAAAAAA','$PL');")"
echo "scan in (expect ok Study time present): $(as $F "select result||' '||team_name||' '||checkin_status from check_in_study('$(code)','$PL');")"
echo "scan again (expect duplicate): $(as $F "select result from check_in_study('$(code)','$PL');")"
echo "not linked (expect not_allowed): $(as $G "select result from check_in_study('$(code)','$PL');")"
echo "not copied to old attendance (expect 0): $(( $($P -c "select count(*) from attendance") - LEG0 ))"
echo "mentor sees list of 2, 1 in (expect 2 1): $(as $V "select count(*)||' '||count(*) filter (where status='present') from study_time_today();")"
echo "coach can't see list (expect not allowed): $(as $C "select count(*) from study_time_today();")"
echo "coach can't read study attendance (expect 0): $(as $C "select count(*) from session_attendance sa join sessions s on s.id=sa.session_id where s.type='study';")"
echo "admin can (expect 1): $(as $A "select count(*) from session_attendance sa join sessions s on s.id=sa.session_id where s.type='study';")"
echo "coach still reads team attendance (expect t): $(as $C "select count(*)>0 from session_attendance;")"
echo "mentor checks in by hand (expect ok): $(as $V "select staff_study_check_in('$OTHER');")"
echo "mentor undo (expect undone): $(as $V "select staff_study_check_in('$OTHER', true);")"
echo "coach can't check in (expect not allowed): $(as $C "select staff_study_check_in('$OTHER');")"
# day ends: everyone else marked absent, session confirmed
$P -c "update sessions set session_date=session_date-1, checkin_closes_at=now()-interval '1 minute' where type='study'"
echo "close fills absents (expect absent confirmed): $(as $A "select close_finished_sessions();" >/dev/null; $P -c "select sa.status||' '||s.status from session_attendance sa join sessions s on s.id=sa.session_id where s.type='study' and sa.player_id='$OTHER'")"
echo "present kept (expect present): $($P -c "select sa.status from session_attendance sa join sessions s on s.id=sa.session_id where s.type='study' and sa.player_id='$PL'")"
echo "study missed counts toward 2-miss (expect t): $($P -c "insert into sessions (team_id, type, session_date, starts_at, status, source) values (null,'study',current_date-3,now()-interval '3 days','confirmed','app') returning id" | head -1 | xargs -I{} $P -c "insert into session_attendance (session_id, player_id, status, method) values ('{}','$OTHER','absent','auto')"; as $A "select check_missed_sessions();" >/dev/null; $P -c "select count(*)>0 from player_alerts where player_id='$OTHER' and assigned_to='$V'")"
$P -c "delete from player_alerts; delete from sessions where type='study'; delete from player_champions"
echo "reconciliation (expect 0): $($P -c 'select count(*) from attendance_reconciliation')"
