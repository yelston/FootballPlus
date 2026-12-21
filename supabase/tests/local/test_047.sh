#!/bin/bash
# STAY in the Game (simple). Run after test_046.sh on the fpt database.
P="psql -h /tmp/pg -p 5499 -U postgres -d fpt -q -At"
DIR=$(cd "$(dirname "$0")/../.." && pwd)
$P -v ON_ERROR_STOP=1 -f "$DIR/migrations/047_stay_in_the_game.sql" >/dev/null 2>&1 || { $P -v ON_ERROR_STOP=1 -f "$DIR/migrations/047_stay_in_the_game.sql"; exit 1; }
$P -v ON_ERROR_STOP=1 -f "$DIR/migrations/047_stay_in_the_game.sql" >/dev/null 2>&1 || exit 1   # runs twice safely
as(){ $P <<SQL 2>&1 | grep -v '^$' | grep -v '^CONTEXT' | grep -v '^DETAIL' | grep -v '^NOTICE' | tail -1
set role authenticated; select set_config('request.jwt.claim.sub','$1',false) \g /dev/null
$2
SQL
}
err(){ $P -c "set role authenticated; select set_config('request.jwt.claim.sub','$1',false); $2" 2>&1 | grep -o "$3" | head -1; }
A=00000000-0000-0000-0000-00000000000a; B=00000000-0000-0000-0000-00000000000b; C=00000000-0000-0000-0000-00000000000c
D=00000000-0000-0000-0000-00000000000d; F=00000000-0000-0000-0000-0000000000ff; E=00000000-0000-0000-0000-0000000000ee
U14=11111111-1111-1111-1111-111111111111
TODAY=$($P -c "select (now() at time zone 'Asia/Singapore')::date")
KID=$($P -c "select player_id from family_links where family_user_id='$F' and status='confirmed' limit 1")
$P -c "delete from player_teams where \"playerId\"='$KID'; insert into player_teams (\"playerId\",\"teamId\") values ('$KID','$U14')"
$P -c "delete from player_alerts where kind='wemwbs'; delete from wemwbs_checks; delete from stay_get_started; update teams set is_stay=false; update app_settings set wemwbs_statements=null, wemwbs_answers=null, wemwbs_copyright=null, wemwbs_licensed=false, stay_lead_id=null, wemwbs_round_label=null, wemwbs_round_until=null"
ST="array['s1','s2','s3','s4','s5','s6','s7','s8','s9','s10','s11','s12','s13','s14']"
AN="array['None of the time','Rarely','Some of the time','Often','All of the time']"

echo "age groups by 1 Jan 2027 (expect U16 16+ 16+ 16+ U16 null): $($P -c "select concat_ws(' ', stay_age_group('2013-12-31',2027), stay_age_group('2011-01-01',2027), stay_age_group('2010-12-31',2027), stay_age_group('2007-01-02',2027), coalesce(stay_age_group('2014-01-01',2027),'null'), coalesce(stay_age_group('2007-01-01',2027),'null'))")"
echo "coach can't mark STAY teams (expect not allowed): $(err $C "select set_stay_team('$U14',true);" 'not allowed')"
as $A "select set_stay_team('$U14',true);" >/dev/null
echo "not due before licence (expect 0): $(as $F "select count(*) from family_wemwbs();")"
echo "13 statements refused (expect needs all 14): $(err $A "select save_stay_settings(null,array['a','b','c','d','e','f','g','h','i','j','k','l','m'],$AN,null,'(c)',false,42,60,null,null);" 'needs all 14')"
echo "licensed without copyright refused (expect copyright line first): $(err $A "select save_stay_settings(null,$ST,$AN,null,null,true,42,60,null,null);" 'copyright line first')"
as $A "select save_stay_settings('$C',$ST,$AN,'Below are some statements','(c) Warwick',true,42,60,null,null);" >/dev/null
echo "joining check due (expect joining 14 5 (c) Warwick): $(as $F "select due||' '||array_length(statements,1)||' '||array_length(answers,1)||' '||copyright from family_wemwbs();")"
echo "other family nothing (expect 0): $(as $E "select count(*) from family_wemwbs();")"
echo "13 answers refused (expect answer all 14): $(err $F "select submit_wemwbs('$KID',array[3,3,3,3,3,3,3,3,3,3,3,3,3]);" 'answer all 14')"
echo "submit 50 (expect t, not due after): $(as $F "select submit_wemwbs('$KID',array[4,4,4,4,4,3,3,3,3,3,3,4,4,4]);") $(as $F "select count(*) from family_wemwbs();")"
echo "no alert for 50 (expect 0): $($P -c "select count(*) from player_alerts where kind='wemwbs'")"
echo "family can't read checks (expect denied): $(as $F "select count(*) from wemwbs_checks;" | grep -o 'permission denied' || echo none)"
echo "wording locked once answered (expect locked): $(err $A "select save_stay_settings('$C',array['x','s2','s3','s4','s5','s6','s7','s8','s9','s10','s11','s12','s13','s14'],$AN,null,'(c) Warwick',true,42,60,null,null);" 'locked')"
as $A "select save_stay_settings('$C',$ST,$AN,'Below are some statements','(c) Warwick',true,42,60,'Window 1 finals',date '$TODAY'+3);" >/dev/null
echo "round open: due again (expect round Window 1 finals): $(as $F "select due||' '||round_label from family_wemwbs();")"
echo "drop of 7 to 43 opens follow-up for lead (expect t 1 coach): $(as $F "select submit_wemwbs('$KID',array[3,3,3,3,3,3,3,3,3,3,3,3,3,4]);") $($P -c "select count(*) from player_alerts where kind='wemwbs' and status='open'") $($P -c "select case when assigned_to='$C' then 'coach' else 'other' end from player_alerts where kind='wemwbs'")"
echo "lead sees names and scores (expect 50|43|-7|middle): $(as $C "select first_total||'|'||latest_total||'|'||change||'|'||band from stay_players() where player_id='$KID';")"
echo "volunteer sees player but not scores (expect 2 null): $(as $D "select checks from stay_players() where player_id='$KID';") $(as $D "select coalesce(latest_total::text,'null') from stay_players() where player_id='$KID';")"
echo "summary (expect 1 with two, avg first 50.0): $(as $D "select with_two||' '||avg_first from stay_wemwbs_summary();")"
echo "paper entry by lead, low band (expect uuid): $(as $C "select enter_wemwbs_paper('$KID',35,date '$TODAY');" | grep -cE '^[0-9a-f-]{36}$')"
echo "still one open follow-up (expect 1): $($P -c "select count(*) from player_alerts where kind='wemwbs' and status='open'")"
echo "volunteer can't enter paper (expect not allowed): $(err $D "select enter_wemwbs_paper('$KID',40,date '$TODAY');" 'not allowed')"
echo "max 5 a year (expect not due): $($P -c "insert into wemwbs_checks (player_id, occasion, total) values ('$KID','paper',50),('$KID','paper',50)"; err $F "select submit_wemwbs('$KID',array[3,3,3,3,3,3,3,3,3,3,3,3,3,3]);" 'not due')"
# Get-started from first STAY check-in
$P -c "delete from stay_get_started"
S=$($P -c "insert into sessions (team_id, session_date, starts_at, ends_at, status, source) values ('$U14', date '$TODAY', now()-interval '1 hour', now()+interval '1 hour', 'open', 'app') returning id" | head -1)
$P -c "insert into session_attendance (session_id, player_id, status, method) values ('$S','$KID','present','qr')" 2>&1 | grep -i error | head -2
echo "first STAY check-in = get-started (expect $TODAY): $($P -c "select started_on from stay_get_started where player_id='$KID'")"
echo "coach can change it (expect t): $(as $C "select set_get_started('$KID', date '$TODAY'-7);")"
echo "stay_players shows group and get-started: $(as $C "select coalesce(age_group,'no dob')||' '||get_started from stay_players() where player_id='$KID';")"
echo "anon blocked (expect denied): $($P -c "set role anon; select * from stay_players();" 2>&1 | grep -o 'permission denied' | head -1)"
$P -c "delete from session_attendance where session_id='$S'; delete from attendance where date=date '$TODAY' and \"teamId\"='$U14'; delete from sessions where id='$S'; delete from player_alerts where kind='wemwbs'; delete from wemwbs_checks; delete from stay_get_started; update teams set is_stay=false; update app_settings set wemwbs_statements=null, wemwbs_answers=null, wemwbs_copyright=null, wemwbs_licensed=false, stay_lead_id=null, wemwbs_round_label=null, wemwbs_round_until=null"
