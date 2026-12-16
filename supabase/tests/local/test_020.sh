P="psql -h /tmp/pg -p 5499 -U postgres -d fpt -q -At"
as(){ $P <<SQL 2>&1 | tail -1
set role authenticated; select set_config('request.jwt.claim.sub','$1',false) \g /dev/null
$2
SQL
}
A=00000000-0000-0000-0000-00000000000a; B=00000000-0000-0000-0000-00000000000b; C=00000000-0000-0000-0000-00000000000c; V=00000000-0000-0000-0000-00000000000d; F=00000000-0000-0000-0000-0000000000ff
U14=11111111-1111-1111-1111-111111111111; U10=22222222-2222-2222-2222-222222222222
PL=$($P -c "select id from players order by \"firstName\" limit 1")
echo "-- mirror: coach inserts legacy attendance for a new date"
as $C "insert into attendance (date,\"playerId\",\"teamId\",\"updatedByUserId\",status) values ('2026-12-10','$PL','$U14','$C','attended');"
echo "new row mirrored: $($P -c "select sa.status||' '||s.session_date from session_attendance sa join sessions s on s.id=sa.session_id where s.session_date='2026-12-10'")"
as $C "update attendance set status='excused', reason='PSLE' where date='2026-12-10' and \"playerId\"='$PL';"
echo "update mirrored: $($P -c "select sa.status||' '||sa.reason from session_attendance sa join sessions s on s.id=sa.session_id where s.session_date='2026-12-10'")"
as $C "update attendance set date='2026-12-11' where date='2026-12-10' and \"playerId\"='$PL';"
echo "date move mirrored: $($P -c "select string_agg(s.session_date::text,',') from session_attendance sa join sessions s on s.id=sa.session_id where s.session_date in ('2026-12-10','2026-12-11')")"
as $C "delete from attendance where date='2026-12-11' and \"playerId\"='$PL';"
echo "delete mirrored (expect 0): $($P -c "select count(*) from session_attendance sa join sessions s on s.id=sa.session_id where s.session_date='2026-12-11'")"
echo "reconciliation rows (expect 0): $($P -c 'select count(*) from attendance_reconciliation')"
echo "-- access"
S14=$($P -c "insert into sessions (team_id,session_date,starts_at) values ('$U14','2026-12-20','2026-12-20 16:00+08') returning id" | head -1)
S10=$($P -c "insert into sessions (team_id,session_date,starts_at) values ('$U10','2026-12-20','2026-12-20 16:00+08') returning id" | head -1)
echo "coach hand check-in own team: $(as $C "insert into session_attendance (session_id,player_id,status,method,recorded_by) values ('$S14','$PL','present','coach_manual','$C') returning status;")"
echo "coach check-in other team (expect RLS error): $(as $C "insert into session_attendance (session_id,player_id,status,method) values ('$S10','$PL','present','coach_manual') returning status;")"
echo "volunteer check-in own team: $(as $V "insert into session_attendance (session_id,player_id,status,method) values ('$S10','$PL','present','team_list') returning status;")"
echo "board check-in (expect RLS error): $(as $B "update session_attendance set status='late' where session_id='$S14' returning status;")"
echo "board read sessions: $(as $B 'select count(*) from sessions;')"
echo "family read sessions (expect 0): $(as $F 'select count(*) from sessions;')"
echo "family read attendance (expect 0): $(as $F 'select count(*) from session_attendance;')"
echo "coach read secrets (expect denied): $(as $C 'select count(*) from session_secrets;')"
echo "coach create session own team: $(as $C "insert into sessions (team_id,session_date) values ('$U14','2026-12-21') returning type;")"
echo "coach create session other team (expect error): $(as $C "insert into sessions (team_id,session_date) values ('$U10','2026-12-21') returning type;")"
echo "admin read reconciliation: $(as $A 'select count(*) from attendance_reconciliation;')"
echo "family read reconciliation (expect 0): $(as $F 'select count(*) from attendance_reconciliation;')"
