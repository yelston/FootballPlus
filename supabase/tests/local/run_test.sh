P="psql -h /tmp/pg -p 5499 -U postgres -d fpt -q -At"
q(){ # role sub sql
$P <<SQL 2>&1 | tail -1
set role $1; select set_config('request.jwt.claim.sub','$2',false); select set_config('request.jwt.claim.role','$1',false);
$3
SQL
}
for who in admin:a board:b coach:c volunteer:d family:ff; do
  n=${who%%:*}; id=$(printf '00000000-0000-0000-0000-%012s' ${who##*:} | tr ' ' 0)
  for t in players teams_log staff_costing staff_timesheet; do
    echo "$n $t: $(q authenticated $id "select count(*) from public.$t;")"
  done
done
echo "anon players: $(q anon '' 'select count(*) from public.players;')"
echo "anon teams_log: $(q anon '' 'select count(*) from public.teams_log;')"
echo "family self-insert as admin: $(q authenticated 00000000-0000-0000-0000-0000000000ff "insert into public.users (id,name,email,role) values ('00000000-0000-0000-0000-0000000000ff','F','family@x','admin');")"
echo "coach insert attendance: $(q authenticated 00000000-0000-0000-0000-00000000000c "insert into public.attendance (date,\"playerId\",\"updatedByUserId\") select '2026-12-01', id, '00000000-0000-0000-0000-00000000000c' from public.players limit 1 returning 1;")"
echo "family insert attendance: $(q authenticated 00000000-0000-0000-0000-0000000000ff "insert into public.attendance (date,\"playerId\",\"updatedByUserId\") select '2026-12-02', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000ff' returning 1;")"
echo "coach truncate: $(q authenticated 00000000-0000-0000-0000-00000000000c 'truncate public.attendance;')"
echo "volunteer add note: $(q authenticated 00000000-0000-0000-0000-00000000000d "insert into public.player_notes (\"playerId\") select id from public.players limit 1 returning 1;")"
