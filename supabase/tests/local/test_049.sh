#!/bin/bash
# STAY extras. Run after test_048.sh on the fpt database.
P="psql -h /tmp/pg -p 5499 -U postgres -d fpt -q -At"
DIR=$(cd "$(dirname "$0")/../.." && pwd)
$P -v ON_ERROR_STOP=1 -f "$DIR/migrations/049_stay_extras.sql" >/dev/null 2>&1 || { $P -v ON_ERROR_STOP=1 -f "$DIR/migrations/049_stay_extras.sql"; exit 1; }
$P -v ON_ERROR_STOP=1 -f "$DIR/migrations/049_stay_extras.sql" >/dev/null 2>&1 || exit 1   # runs twice safely
as(){ $P <<SQL 2>&1 | grep -v '^$' | grep -v '^CONTEXT' | grep -v '^DETAIL' | grep -v '^NOTICE' | grep -v '^PL/pgSQL' | tail -1
set role authenticated; select set_config('request.jwt.claim.sub','$1',false) \g /dev/null
$2
SQL
}
A=00000000-0000-0000-0000-00000000000a; C=00000000-0000-0000-0000-00000000000c; D=00000000-0000-0000-0000-00000000000d
F=00000000-0000-0000-0000-0000000000ff; E=00000000-0000-0000-0000-0000000000ee
U14=11111111-1111-1111-1111-111111111111
TODAY=$($P -c "select (now() at time zone 'Asia/Singapore')::date")
KID=$($P -c "select player_id from family_links where family_user_id='$F' and status='confirmed' limit 1")
$P -c "delete from stay_windows; update teams set is_stay=false; delete from player_teams where \"playerId\"='$KID'; insert into player_teams (\"playerId\",\"teamId\") values ('$KID','$U14'); update teams set is_stay=true where id='$U14'"
$P -c "delete from session_attendance where session_id in (select id from sessions where team_id='$U14' and session_date > date '$TODAY' - 60); delete from sessions where team_id='$U14' and session_date > date '$TODAY' - 60"
mk(){ $P -c "insert into sessions (team_id, session_date, status, source) values ('$U14', date '$TODAY' + $1, '$2', 'app') returning id" | head -1; }
# Window: match day 1 = today, so weekly sessions count from today-42. Sessions at -50 (too early), -30, -20, -10, today; one cancelled at -5; one in the future (+7, a match day).
S0=$(mk -50 closed); S1=$(mk -30 closed); S2=$(mk -20 closed); S3=$(mk -10 closed); S4=$(mk 0 open); S5=$(mk -5 cancelled); S6=$(mk 7 scheduled)
for s in $S0 $S1 $S2 $S4; do $P -c "insert into session_attendance (session_id, player_id, status, method) values ('$s','$KID','present','qr')" >/dev/null 2>&1; done
echo "volunteer can't add windows (expect not allowed): $(as $D "select save_stay_window(null,'W1',date '$TODAY'-60,array[date '$TODAY', date '$TODAY'+7],date '$TODAY'+14,80);" | grep -o 'not allowed')"
echo "finals before match days refused (expect after the match days): $(as $A "select save_stay_window(null,'W1',date '$TODAY'-60,array[date '$TODAY', date '$TODAY'+7],date '$TODAY'+3,80);" | grep -o 'after the match days')"
W=$(as $A "select save_stay_window(null,'Window 1',date '$TODAY'-60,array[date '$TODAY'+7, date '$TODAY'],date '$TODAY'+14,80);")
echo "window saved (expect uuid): $(echo $W | grep -cE '^[0-9a-f-]{36}$')"
echo "kid 3 of 4, needs 4, not reached (expect 4 3 4 f f): $(as $C "select sessions||' '||attended||' '||needed||' '||reached||' '||award from stay_window_awards('$W') where player_id='$KID';")"
as $A "select save_stay_window('$W','Window 1',date '$TODAY'-60,array[date '$TODAY'+7, date '$TODAY'],date '$TODAY'+14,75);" >/dev/null
echo "level 75%: reached (expect 3 t): $(as $C "select needed||' '||reached from stay_window_awards('$W') where player_id='$KID';")"
as $A "select save_stay_window('$W','Window 1',date '$TODAY'-60,array[date '$TODAY'+7, date '$TODAY'],date '$TODAY'+14,80);" >/dev/null
$P -c "insert into role_log (player_id, role_key, started_on) values ('$KID','huddle_lead', date '$TODAY'-3)" >/dev/null
echo "role gives award without level (expect f t 1): $(as $C "select reached||' '||award||' '||roles from stay_window_awards('$W') where player_id='$KID';")"
echo "family sees own progress (expect Window 1 4 3 4 80): $(as $F "select window_label||' '||sessions||' '||attended||' '||needed||' '||award_level from family_stay_progress();")"
echo "other family sees nothing (expect 0): $(as $E "select count(*) from family_stay_progress();")"
echo "family can't see awards list (expect 0): $(as $F "select count(*) from stay_window_awards('$W');")"
echo "grand finale: not reached (expect 0): $(as $C "select count(*) from stay_grand_finale(extract(year from date '$TODAY'-60)::int);")"
$P -c "insert into session_attendance (session_id, player_id, status, method) values ('$S3','$KID','late','coach_manual')" >/dev/null
echo "grand finale after 4 of 4 (expect 1): $(as $C "select count(*) from stay_grand_finale(extract(year from date '$TODAY'-60)::int);")"
echo "anon blocked (expect denied): $($P -c "set role anon; select * from family_stay_progress();" 2>&1 | grep -o 'permission denied' | head -1)"
echo "internal not callable (expect denied): $(as $A "select count(*) from stay_window_rows('$W');" | grep -o 'permission denied')"
# Shout-outs
echo "volunteer gives shout-out (expect uuid): $(as $D "select give_shoutout('$KID','helped_teammate');" | grep -cE '^[0-9a-f-]{36}$')"
echo "+1 point (expect 1): $($P -c "select coalesce(sum(points),0) from point_awards where player_id='$KID' and rule_key='shout_out'")"
echo "bad reason refused (expect from the list): $(as $D "select give_shoutout('$KID','nice hair');" | grep -o 'from the list')"
echo "family can't give (expect not allowed): $(as $F "select give_shoutout('$KID','fair_play');" | grep -o 'not allowed')"
SO=$($P -c "select id from stay_shoutouts where player_id='$KID' limit 1")
echo "volunteer can't hide (expect not allowed): $(as $D "select hide_shoutout('$SO',true);" | grep -o 'not allowed')"
# Team points
as $C "select tick_stay_huddle('$W','$U14',date '$TODAY',true,true);" >/dev/null
echo "huddle on non-match day refused (expect match days): $(as $C "select tick_stay_huddle('$W','$U14',date '$TODAY'+1,true,true);" | grep -o "match days")"
echo "team points: huddle 1, shout-out shown (expect 1 1): $(as $C "select (x->'huddles'->>'points')||' '||jsonb_array_length(x->'shoutouts') from jsonb_array_elements(stay_team_points('$W')) x where x->>'team_id'='$U14';")"
echo "family team page (expect 1 1): $(as $F "select (family_stay_team('$KID')->'huddles'->>'points')||' '||jsonb_array_length(family_stay_team('$KID')->'shoutouts');")"
as $A "select hide_shoutout('$SO',true);" >/dev/null
echo "hidden shout-out gone for family, points kept (expect 0 1): $(as $F "select jsonb_array_length(family_stay_team('$KID')->'shoutouts');") $($P -c "select count(*) from point_awards where player_id='$KID' and rule_key='shout_out'")"
echo "other family can't see team (expect not allowed): $(as $E "select family_stay_team('$KID');" | grep -o 'not allowed')"
$P -c "insert into stay_get_started (player_id, started_on) values ('$KID', date '$TODAY'-30) on conflict (player_id) do update set started_on=excluded.started_on" >/dev/null
echo "new friend +1 (expect 1): $(as $C "select x->'friends'->>'points' from jsonb_array_elements(stay_team_points('$W')) x where x->>'team_id'='$U14';")"
$P -c "insert into wemwbs_checks (player_id, occasion, total, taken_on) values ('$KID','paper',45,date '$TODAY'-100),('$KID','paper',50,date '$TODAY'+14)" >/dev/null
echo "surveys: squad done share (expect done>=1): $(as $C "select x->'surveys'->>'done'||' of '||(x->'surveys'->>'squad') from jsonb_array_elements(stay_team_points('$W')) x where x->>'team_id'='$U14';")"
# Captain votes
echo "no ballot before voting opens (expect 0): $(as $F "select jsonb_array_length(family_stay_ballots());")"
as $A "select set_stay_votes_open('$W',true);" >/dev/null
echo "no ballot for non-captain (expect 0): $(as $F "select jsonb_array_length(family_stay_ballots());")"
$P -c "insert into role_log (player_id, role_key, started_on) values ('$KID','captain', date '$TODAY'-20)" >/dev/null
OTHER=$($P -c "select pt.\"playerId\" from player_teams pt where pt.\"teamId\"='$U14' and pt.\"playerId\"<>'$KID' limit 1")
if [ -z "$OTHER" ]; then OTHER=$($P -c "select id from players where id<>'$KID' limit 1"); $P -c "insert into player_teams (\"playerId\",\"teamId\") values ('$OTHER','$U14')"; ADDED=1; fi
echo "captain gets a ballot (expect 1): $(as $F "select jsonb_array_length(family_stay_ballots());")"
echo "can't vote for self (expect another STAY player): $(as $F "select cast_stay_vote('$W','best_buddy','$KID','$KID');" | grep -o 'another STAY player')"
echo "vote (expect t t): $(as $F "select cast_stay_vote('$W','best_buddy','$KID','$OTHER');") $(as $F "select cast_stay_vote('$W','best_buddy','$KID','$OTHER');")"
echo "other family can't vote as kid (expect not allowed): $(as $E "select cast_stay_vote('$W','best_teammate','$KID','$OTHER');" | grep -o 'not allowed')"
echo "totals (expect best_buddy 1 1 1): $(as $C "select award||' '||votes||' '||captains||' '||voted from stay_vote_totals('$W');")"
as $A "select set_stay_votes_open('$W',false);" >/dev/null
echo "closed (expect voting is closed): $(as $F "select cast_stay_vote('$W','best_teammate','$KID','$OTHER');" | grep -o 'voting is closed')"
# Impact
echo "impact (expect players>=1 three_months 1 up 1): $(as $D "select (stay_impact()->>'players')||' '||(stay_impact()->>'three_months')||' '||(stay_impact()->>'up_3_after_3m');")"
echo "volunteer can't export (expect not allowed): $(as $D "select count(*) from stay_impact_export();" | grep -o 'not allowed')"
echo "lead export: code, no name, change 5 (expect 8 5): $(as $A "select length(code)||' '||change from stay_impact_export() where change is not null limit 1;")"
$P -c "delete from wemwbs_checks where player_id='$KID'; delete from stay_get_started where player_id='$KID'; delete from role_log where player_id='$KID' and role_key='captain'; delete from point_awards where rule_key='shout_out'; delete from stay_shoutouts" >/dev/null
[ -n "$ADDED" ] && $P -c "delete from player_teams where \"playerId\"='$OTHER' and \"teamId\"='$U14'" >/dev/null
echo "delete window (expect t): $(as $A "select delete_stay_window('$W');")"
$P -c "delete from role_log where player_id='$KID' and role_key='huddle_lead'; delete from session_attendance where session_id in (select id from sessions where team_id='$U14' and session_date > date '$TODAY' - 60); delete from attendance where \"teamId\"='$U14' and date > date '$TODAY' - 60; delete from sessions where team_id='$U14' and session_date > date '$TODAY' - 60; update teams set is_stay=false; delete from stay_windows" >/dev/null 2>&1
