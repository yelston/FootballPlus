#!/bin/bash
# Parent extras: schedule, events, "can't come". Run after test_042.sh on the fpt database.
P="psql -h /tmp/pg -p 5499 -U postgres -d fpt -q -At"
DIR=$(cd "$(dirname "$0")/../.." && pwd)
$P -v ON_ERROR_STOP=1 -f "$DIR/migrations/043_parent_extras.sql" >/dev/null 2>&1 || { $P -v ON_ERROR_STOP=1 -f "$DIR/migrations/043_parent_extras.sql"; exit 1; }
$P -v ON_ERROR_STOP=1 -f "$DIR/migrations/043_parent_extras.sql" >/dev/null 2>&1 || exit 1   # runs twice safely
as(){ $P <<SQL 2>&1 | grep -v '^$' | grep -v '^CONTEXT' | grep -v '^DETAIL' | tail -1
set role authenticated; select set_config('request.jwt.claim.sub','$1',false) \g /dev/null
$2
SQL
}
A=00000000-0000-0000-0000-00000000000a; B=00000000-0000-0000-0000-00000000000b
C=00000000-0000-0000-0000-00000000000c; D=00000000-0000-0000-0000-00000000000d
F=00000000-0000-0000-0000-0000000000ff; E=00000000-0000-0000-0000-0000000000ee
U14=11111111-1111-1111-1111-111111111111; U10=22222222-2222-2222-2222-222222222222
TODAY=$($P -c "select (now() at time zone 'Asia/Singapore')::date")
DOW=$($P -c "select extract(dow from date '$TODAY')::int")
KID=$($P -c "select player_id from family_links where family_user_id='$F' and status='confirmed' limit 1")
$P -c "delete from absence_notices; delete from team_events; delete from team_schedule"
$P -c "delete from player_teams where \"playerId\"='$KID'; insert into player_teams (\"playerId\",\"teamId\") values ('$KID','$U14')"
echo "volunteer can't set U14 schedule (expect not allowed): $(as $D "select save_schedule_slot('$U14',$DOW,'16:00','18:00','Field');" | grep -o 'not allowed' || echo none)"
SL=$(as $C "select save_schedule_slot('$U14',$DOW,'16:00','18:00','Kallang field');")
echo "coach sets weekly slot (expect uuid): $([[ $SL =~ ^[0-9a-f-]{36}$ ]] && echo uuid || echo $SL)"
echo "end before start refused (expect violates): $($P -c "set role authenticated; select set_config('request.jwt.claim.sub','$C',false); select save_schedule_slot('$U14',1,'18:00','16:00');" 2>&1 | grep -o violates | head -1)"
M=$(as $C "select save_team_event('$U14','match',date '$TODAY'+3,'09:00','11:00',null,'Lions FC','Jurong');")
X=$(as $C "select save_team_event('$U14','cancelled',date '$TODAY'+7);")
echo "family sees 3 weekly trainings + match in 21 days, week 2 cancelled (expect 4 1 1): $(as $F "select count(*) from family_upcoming(21);") $(as $F "select count(*) from family_upcoming(21) where kind='match' and opponent='Lions FC';") $(as $F "select count(*) from family_upcoming(21) where cancelled;")"
echo "other family sees nothing (expect 0): $(as $E "select count(*) from family_upcoming(21);")"
echo "family can't read tables (expect 0 0 0): $(as $F "select count(*) from team_schedule;") $(as $F "select count(*) from team_events;") $(as $F "select count(*) from absence_notices;")"
echo "family can't call team_upcoming directly (expect denied): $(as $F "select count(*) from team_upcoming('$U14');" | grep -o 'permission denied' || echo none)"
echo "staff upcoming (expect 7): $(as $C "select count(*) from staff_team_upcoming('$U14', 42);")"
echo "board staff upcoming (expect 0): $(as $B "select count(*) from staff_team_upcoming('$U14', 42);")"
echo "cancelled day carries its cancellation id (expect t): $(as $C "select bool_and(event_id='$X') from staff_team_upcoming('$U14', 42) where cancelled;")"
echo "family reports sick today (expect uuid): $(as $F "select report_absence('$KID','$U14',date '$TODAY','sick');" | grep -Eo '^[0-9a-f-]{36}$' >/dev/null && echo uuid)"
echo "past date refused (expect pick today): $(as $F "select report_absence('$KID','$U14',date '$TODAY'-1,'sick');" | grep -o 'pick today' || echo none)"
echo "wrong team refused (expect not on this team): $(as $F "select report_absence('$KID','$U10',date '$TODAY','sick');" | grep -o 'not on this team' || echo none)"
echo "other family refused (expect not allowed): $(as $E "select report_absence('$KID','$U14',date '$TODAY','sick');" | grep -o 'not allowed' || echo none)"
echo "bad reason refused (expect pick a reason): $(as $F "select report_absence('$KID','$U14',date '$TODAY','bored');" | grep -o 'pick a reason' || echo none)"
echo "family sees reason (expect sick): $(as $F "select absence_reason from family_upcoming(21) where item_date=date '$TODAY' and kind='training';")"
echo "coach sees today's notice (expect sick): $(as $C "select reason from team_absence_notices('$U14');")"
S=$($P -c "insert into sessions (team_id, session_date, starts_at, ends_at, status, source) values ('$U14', date '$TODAY', now()-interval '3 hours', now()-interval '1 hour', 'open', 'app') returning id" | head -1)
$P -c "select close_finished_sessions()" >/dev/null
echo "auto absence becomes excused with reason (expect excused|sick): $($P -c "select status||'|'||reason from session_attendance where session_id='$S' and player_id='$KID'")"
echo "legacy mirror says excused (expect excused): $($P -c "select a.status from attendance a join session_attendance sa on sa.legacy_attendance_id=a.id where sa.session_id='$S' and sa.player_id='$KID'")"
OTHERKID=$($P -c "select \"playerId\" from player_teams where \"teamId\"='$U14' and \"playerId\"<>'$KID' limit 1")
echo "teammate without notice stays absent (expect absent): $($P -c "select status from session_attendance where session_id='$S' and player_id='$OTHERKID'")"
# Notice sent after the auto absence: flips to excused.
$P -c "update session_attendance set status='absent', reason=null, reason_note=null where session_id='$S' and player_id='$KID'"
$P -c "delete from absence_notices"
as $F "select report_absence('$KID','$U14',date '$TODAY','no_transport','Car broke down');" >/dev/null
echo "late notice flips absent to excused (expect excused|no_transport|Car broke down): $($P -c "select status||'|'||reason||'|'||reason_note from session_attendance where session_id='$S' and player_id='$KID'")"
echo "check-in still wins (present stays present) (expect present): $($P -c "update session_attendance set status='present' where session_id='$S' and player_id='$KID'"; as $F "select report_absence('$KID','$U14',date '$TODAY','sick');" >/dev/null; $P -c "select status from session_attendance where session_id='$S' and player_id='$KID'")"
echo "cancel notice (expect t 0): $(as $F "select cancel_absence('$KID','$U14',date '$TODAY');") $($P -c "select count(*) from absence_notices")"
echo "coach removes slot (expect t, 1 left in upcoming = match): $(as $C "select remove_schedule_slot('$SL');") $(as $F "select count(*) from family_upcoming(21);")"
echo "volunteer can't delete U14 event (expect not allowed): $(as $D "select delete_team_event('$M');" | grep -o 'not allowed' || echo none)"
echo "coach deletes event (expect t): $(as $C "select delete_team_event('$M');")"
echo "direct insert blocked (expect denied): $(as $A "insert into absence_notices (player_id, team_id, notice_date, reason) values ('$KID','$U14',current_date,'sick');" | grep -o 'permission denied' || echo none)"
echo "anon can't call (expect denied): $($P -c "set role anon; select family_upcoming(7);" 2>&1 | grep -o 'permission denied' | head -1)"
$P -c "delete from session_attendance where session_id='$S'; delete from attendance where date=date '$TODAY' and \"teamId\"='$U14'; delete from sessions where id='$S'; delete from absence_notices; delete from team_events; delete from team_schedule"
