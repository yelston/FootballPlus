P="psql -h /tmp/pg -p 5499 -U postgres -d fpt -q -At"
as(){ $P <<SQL 2>&1 | grep -v '^$' | tail -1
set role authenticated; select set_config('request.jwt.claim.sub','$1',false) \g /dev/null
$2
SQL
}
C=00000000-0000-0000-0000-00000000000c; F=00000000-0000-0000-0000-0000000000ff; V=00000000-0000-0000-0000-00000000000d
U14=11111111-1111-1111-1111-111111111111
$P -c "delete from player_teams where \"teamId\"='$U14'; insert into player_teams (\"playerId\",\"teamId\") select id,'$U14' from players order by \"firstName\" limit 3;"
read P1 P2 P3 <<< $($P -c "select string_agg(\"playerId\"::text,' ') from player_teams where \"teamId\"='$U14'")
S=$(as $C "insert into sessions (team_id,session_date,starts_at,ends_at,status) values ('$U14','2026-12-17','2026-12-17 16:00+08','2026-12-17 18:00+08','open') returning id;")
echo "session $S created_by: $($P -c "select created_by from sessions where id='$S'")"
echo "coach gets key: $(as $C "select length(secret_hex)||' '||interval_seconds from get_session_checkin_key('$S');")"
echo "family gets key (expect error): $(as $F "select * from get_session_checkin_key('$S');")"
echo "volunteer not on U14 gets key (expect error): $(as $V "select * from get_session_checkin_key('$S');")"
as $C "insert into session_attendance (session_id,player_id,status,method) values ('$S','$P1','present','coach_manual');" >/dev/null
echo "mirrored to attendance: $($P -c "select status||' pts='||points||' by='||\"updatedByUserId\" from attendance where date='2026-12-17' and \"playerId\"='$P1'")"
echo "linked: $($P -c "select legacy_attendance_id is not null from session_attendance where session_id='$S' and player_id='$P1'")"
echo "no echo legacy session (expect 0): $($P -c "select count(*) from sessions where source='legacy' and session_date='2026-12-17'")"
as $C "update session_attendance set status='late' where session_id='$S' and player_id='$P1';" >/dev/null
echo "late mirrored: $($P -c "select status||' pts='||points from attendance where date='2026-12-17' and \"playerId\"='$P1'")"
as $C "insert into session_attendance (session_id,player_id,status,method) values ('$S','$P2','present','qr');" >/dev/null
as $C "delete from session_attendance where session_id='$S' and player_id='$P2';" >/dev/null
echo "delete mirrored (expect 0): $($P -c "select count(*) from attendance where date='2026-12-17' and \"playerId\"='$P2'")"
echo "confirm marks absent: $(as $C "select confirm_session('$S');")"
echo "after confirm: $($P -c "select string_agg(status,',' order by status) from session_attendance where session_id='$S'") / session $($P -c "select status from sessions where id='$S'")"
echo "attendance rows for day: $($P -c "select string_agg(status||':'||points,',' order by status) from attendance where date='2026-12-17'")"
echo "family confirm (expect error): $(as $F "select confirm_session('$S');")"
echo "reconciliation (expect 0): $($P -c 'select count(*) from attendance_reconciliation')"
echo "old screen still mirrors forward: $(as $C "insert into attendance (date,\"playerId\",\"teamId\",\"updatedByUserId\",status) values ('2026-12-18','$P1','$U14','$C','attended') returning 1;") -> $($P -c "select count(*) from session_attendance sa join sessions s on s.id=sa.session_id where s.session_date='2026-12-18' and s.source='legacy'")"
echo "reconciliation (expect 0): $($P -c 'select count(*) from attendance_reconciliation')"
