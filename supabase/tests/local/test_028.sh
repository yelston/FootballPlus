#!/bin/bash
# 2-missed-sessions follow-ups. Run after test_027.sh on the fpt database.
P="psql -h /tmp/pg -p 5499 -U postgres -d fpt -q -At"
DIR=$(cd "$(dirname "$0")/../.." && pwd)
$P -f "$DIR/migrations/028_missed_session_alerts.sql" >/dev/null
as(){ $P <<SQL 2>&1 | grep -v '^$' | tail -1
set role authenticated; select set_config('request.jwt.claim.sub','$1',false) \g /dev/null
$2
SQL
}
A=00000000-0000-0000-0000-00000000000a; C=00000000-0000-0000-0000-00000000000c
V=00000000-0000-0000-0000-00000000000d; F=00000000-0000-0000-0000-0000000000ff
U14=11111111-1111-1111-1111-111111111111
$P -c "delete from player_alerts; delete from sessions where source='app'; update teams set \"mainCoachId\"='$C' where id='$U14'"
PL=$($P -c "select \"playerId\" from player_teams where \"teamId\"='$U14' order by \"playerId\" limit 1")
OT=$($P -c "select \"playerId\" from player_teams where \"teamId\"='$U14' order by \"playerId\" offset 1 limit 1")
# three ended sessions, 42, 41 and 40 days ago (scan-started, so they close at midnight);
# dates away from the other tests' fixtures, which would count as being there that day
$P -c "delete from attendance where \"teamId\"='$U14' and date between current_date - 42 and current_date - 40" >/dev/null
mk(){ $P -c "insert into sessions (team_id, session_date, starts_at, status, checkin_opens_at, checkin_closes_at, source) values ('$U14', current_date - $1, now() - interval '$1 days', 'open', now() - interval '$1 days', ((current_date - $1 + 1)::timestamp at time zone 'Asia/Singapore'), 'app') returning id" | head -1; }
S3=$(mk 42); S2=$(mk 41); S1=$(mk 40)
in_(){ $P -c "insert into session_attendance (session_id, player_id, status, method) values ('$1','$2','present','qr')"; }
in_ $S3 $PL; in_ $S3 $OT; in_ $S2 $OT   # PL misses S2 and S1; OT misses only S1
for X in $($P -c "select \"playerId\" from player_teams where \"teamId\"='$U14' and \"playerId\" not in ('$PL','$OT')"); do in_ $S3 $X; in_ $S2 $X; in_ $S1 $X; done   # the rest came every time
echo "close runs the check: $(as $C "select close_finished_sessions() > 0;")"
echo "one follow-up, for PL, 2 missed, to main coach (expect 1 t 2 t): $($P -c "select count(*)||' '||bool_and(player_id='$PL')||' '||max(missed_count)||' '||bool_and(assigned_to='$C') from player_alerts")"
echo "keyed by first miss S2 (expect t): $($P -c "select first_missed_session_id='$S2' from player_alerts")"
echo "re-run adds nothing (expect 1): $(as $A "select check_missed_sessions();") $($P -c "select count(*) from player_alerts")"
echo "coach sees it (expect 1): $(as $C "select count(*) from player_alerts;")"
echo "family sees nothing (expect 0): $(as $F "select count(*) from player_alerts;")"
echo "family cannot run check (expect not allowed): $(as $F "select check_missed_sessions();")"
echo "no direct insert (expect denied): $(as $C "insert into player_alerts (player_id) values ('$PL');")"
echo "mentor wins when set (expect t): $($P -c "update players set mentor_id='$A' where id='$PL'; delete from player_alerts;") $(as $A "select check_missed_sessions();" >/dev/null; $P -c "select bool_and(assigned_to='$A') from player_alerts")"
AL=$($P -c "select id from player_alerts limit 1")
echo "volunteer not on team cannot close (expect not allowed): $(as $V "select close_player_alert('$AL','called mum');")"
echo "mentor closes with note (expect done called mum): $(as $A "select close_player_alert('$AL','called mum');" >/dev/null; $P -c "select status||' '||note from player_alerts where id='$AL'")"
echo "closed follow-up isn't reopened (expect done): $(as $A "select check_missed_sessions();" >/dev/null; $P -c "select status from player_alerts where id='$AL'")"
echo "excused doesn't count (expect 0): $($P -c "delete from player_alerts; update session_attendance set status='excused', method='coach_manual' where session_id='$S2' and player_id='$PL'"; as $A "select check_missed_sessions();" >/dev/null; $P -c "select count(*) from player_alerts")"
$P -c "update players set mentor_id=null"
echo "reconciliation (expect 0): $($P -c 'select count(*) from attendance_reconciliation')"
