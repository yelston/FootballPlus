#!/bin/bash
# Wellbeing check. Run after test_040.sh on the fpt database.
P="psql -h /tmp/pg -p 5499 -U postgres -d fpt -q -At"
DIR=$(cd "$(dirname "$0")/../.." && pwd)
$P -v ON_ERROR_STOP=1 -f "$DIR/migrations/041_wellbeing_check.sql" >/dev/null 2>&1 || { $P -v ON_ERROR_STOP=1 -f "$DIR/migrations/041_wellbeing_check.sql"; exit 1; }
$P -v ON_ERROR_STOP=1 -f "$DIR/migrations/041_wellbeing_check.sql" >/dev/null 2>&1 || exit 1   # runs twice safely
as(){ $P <<SQL 2>&1 | grep -v '^$' | grep -v '^CONTEXT' | grep -v '^DETAIL' | tail -1
set role authenticated; select set_config('request.jwt.claim.sub','$1',false) \g /dev/null
$2
SQL
}
A=00000000-0000-0000-0000-00000000000a; B=00000000-0000-0000-0000-00000000000b
C=00000000-0000-0000-0000-00000000000c; D=00000000-0000-0000-0000-00000000000d
F=00000000-0000-0000-0000-0000000000ff; E=00000000-0000-0000-0000-0000000000ee
U14=11111111-1111-1111-1111-111111111111
KID=$($P -c "select player_id from family_links where family_user_id='$F' and status='confirmed' limit 1")
$P -c "delete from player_alerts where kind='low_wellbeing'; delete from wellbeing_checks; update players set mentor_id=null where id='$KID'"
$P -c "delete from player_teams where \"playerId\"='$KID'; insert into player_teams (\"playerId\",\"teamId\") values ('$KID','$U14')"
$P -c "update teams set \"mainCoachId\"='$C' where id='$U14'"
S=$($P -c "insert into sessions (team_id, session_date, starts_at, ends_at, status, source) values ('$U14', (now() at time zone 'Asia/Singapore')::date, now(), now()+interval '2 hours', 'open', 'app') returning id" | head -1)
OLD=$($P -c "insert into sessions (team_id, session_date, starts_at, ends_at, status, source) values ('$U14', current_date-7, now()-interval '7 days', now()-interval '7 days'+interval '2 hours', 'closed', 'app') returning id" | head -1)
echo "not checked in yet refused (expect check in first): $(as $F "select record_wellbeing('$S','$KID',4);" | grep -o 'check in first' || echo none)"
$P -c "insert into session_attendance (session_id, player_id, status, method, checked_in_at) values ('$S','$KID','present','qr',now()), ('$OLD','$KID','present','qr',now()-interval '7 days')"
echo "old session refused (expect check in first): $(as $F "select record_wellbeing('$OLD','$KID',4);" | grep -o 'check in first' || echo none)"
echo "other family refused (expect not allowed): $(as $E "select record_wellbeing('$S','$KID',4);" | grep -o 'not allowed' || echo none)"
echo "staff can't answer for a child (expect not allowed): $(as $C "select record_wellbeing('$S','$KID',4);" | grep -o 'not allowed' || echo none)"
echo "bad score refused (expect pick 1 to 5): $(as $F "select record_wellbeing('$S','$KID',7);" | grep -o 'pick 1 to 5' || echo none)"
echo "family answers 4 (expect ok): $(as $F "select record_wellbeing('$S','$KID',4);")"
echo "no follow-up for 4 (expect 0): $($P -c "select count(*) from player_alerts where kind='low_wellbeing'")"
echo "family sees today's answer (expect 4): $(as $F "select score from my_wellbeing_today();")"
echo "family can't read table (expect 0): $(as $F "select count(*) from wellbeing_checks;")"
echo "changes to 2 (expect follow_up): $(as $F "select record_wellbeing('$S','$KID',2);")"
echo "one row, follow-up for main coach (expect 1 1): $($P -c "select count(*) from wellbeing_checks") $($P -c "select count(*) from player_alerts where kind='low_wellbeing' and assigned_to='$C' and wellbeing_score=2")"
echo "changes to 1, still one follow-up (expect 1 1): $(as $F "select record_wellbeing('$S','$KID',1);" >/dev/null; $P -c "select count(*) from player_alerts where kind='low_wellbeing'") $($P -c "select wellbeing_score from player_alerts where kind='low_wellbeing'")"
echo "coach sees the follow-up (expect 1): $(as $C "select count(*) from player_alerts where kind='low_wellbeing';")"
echo "coach reads history (expect 1): $(as $C "select score from player_wellbeing('$KID');")"
echo "volunteer on another team sees nothing (expect 0 0): $(as $D "select count(*) from wellbeing_checks;") $(as $D "select count(*) from player_wellbeing('$KID');")"
echo "board sees nothing (expect 0): $(as $B "select count(*) from wellbeing_checks;")"
echo "coach closes follow-up (expect ok): $(as $C "select close_player_alert(id, 'Chatted with mum') from player_alerts where kind='low_wellbeing';" >/dev/null && echo ok)"
echo "closed stays closed when score changes (expect done 1): $(as $F "select record_wellbeing('$S','$KID',2);" >/dev/null; $P -c "select status, wellbeing_score from player_alerts where kind='low_wellbeing'" | tr '|' ' ')"
$P -c "update players set mentor_id='$D' where id='$KID'"
S2=$($P -c "insert into sessions (team_id, type, session_date, starts_at, status, source) values (null, 'study', (now() at time zone 'Asia/Singapore')::date, now(), 'open', 'app') returning id" | head -1)
$P -c "insert into session_attendance (session_id, player_id, status, method, checked_in_at) values ('$S2','$KID','present','qr',now())"
echo "study time low score goes to mentor (expect follow_up 1): $(as $F "select record_wellbeing('$S2','$KID',1);") $($P -c "select count(*) from player_alerts where kind='low_wellbeing' and assigned_to='$D' and team_id is null")"
echo "mentor reads it (expect 2): $(as $D "select count(*) from wellbeing_checks;")"
echo "direct insert blocked (expect denied): $(as $A "insert into wellbeing_checks (player_id, session_id, score) values ('$KID','$S',3);" | grep -o 'permission denied' || echo none)"
echo "anon can't call (expect denied): $($P -c "set role anon; select my_wellbeing_today();" 2>&1 | grep -o 'permission denied' | head -1)"
echo "missed-sessions alerts still allowed (expect t): $($P -c "select pg_get_constraintdef(oid) like '%missed_sessions%' from pg_constraint where conname='player_alerts_kind_check'")"
$P -c "delete from player_alerts where kind='low_wellbeing'; delete from wellbeing_checks; delete from session_attendance where session_id in ('$S','$OLD','$S2'); delete from sessions where id in ('$S','$OLD','$S2'); update players set mentor_id=null where id='$KID'"
