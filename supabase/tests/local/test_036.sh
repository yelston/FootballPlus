#!/bin/bash
# Superhero points. Run after test_035.sh on the fpt database.
P="psql -h /tmp/pg -p 5499 -U postgres -d fpt -q -At"
DIR=$(cd "$(dirname "$0")/../.." && pwd)
$P -v ON_ERROR_STOP=1 -f "$DIR/migrations/036_superhero_points.sql" >/dev/null || exit 1
$P -f "$DIR/migrations/036_superhero_points.sql" >/dev/null 2>&1   # runs twice safely
as(){ $P <<SQL 2>&1 | grep -v '^$' | grep -v '^CONTEXT' | tail -1
set role authenticated; select set_config('request.jwt.claim.sub','$1',false) \g /dev/null
$2
SQL
}
A=00000000-0000-0000-0000-00000000000a; B=00000000-0000-0000-0000-00000000000b
C=00000000-0000-0000-0000-00000000000c; V=00000000-0000-0000-0000-00000000000d
F=00000000-0000-0000-0000-0000000000ff; E=00000000-0000-0000-0000-0000000000ee
U14=11111111-1111-1111-1111-111111111111; U10=22222222-2222-2222-2222-222222222222
KID=$($P -c "select player_id from family_links where family_user_id='$F' and status='confirmed' limit 1")
$P -c "delete from player_teams where \"playerId\"='$KID'; insert into player_teams (\"playerId\",\"teamId\") values ('$KID','$U14')"
$P -c "delete from point_awards where player_id='$KID'"
EARLIER=$($P -c "select earlier_points('$KID')")
echo "earlier points = old attendance points not from app (expect t): $($P -c "select $EARLIER = coalesce((select sum(points) from attendance a where \"playerId\"='$KID' and not exists (select 1 from session_attendance sa where sa.legacy_attendance_id=a.id and sa.method<>'legacy_import')),0)")"
# 5 app sessions on past days for U14
for d in 70 69 68 67 66; do
  $P -c "insert into sessions (team_id, session_date, starts_at, ends_at, status, source) values ('$U14', current_date-$d, (current_date-$d)+time '16:00', (current_date-$d)+time '18:00', 'closed', 'app')"
done
S=($($P -c "select id from sessions where team_id='$U14' and session_date between current_date-70 and current_date-66 and source='app' order by session_date"))
ci(){ $P -c "insert into session_attendance (session_id, player_id, status, method, checked_in_at) values ('$1','$KID','$2','qr',now()) on conflict (session_id, player_id) do update set status=excluded.status"; }
ci ${S[0]} present
echo "check-in gives 10 + on time 5 (expect 15): $($P -c "select sum(points) from point_awards where player_id='$KID'")"
ci ${S[1]} late
echo "late gives 10 only (expect 25): $($P -c "select sum(points) from point_awards where player_id='$KID'")"
ci ${S[2]} present; ci ${S[3]} present
echo "4 in a row gives streak 20 (expect 1 75): $($P -c "select count(*) filter (where rule_key='streak')||' '||sum(points) from point_awards where player_id='$KID'")"
$P -c "update session_attendance set status='absent' where session_id='${S[3]}' and player_id='$KID'"
echo "undo 4th takes back 10+5+20 (expect 0 40): $($P -c "select count(*) filter (where rule_key='streak')||' '||sum(points) from point_awards where player_id='$KID'")"
ci ${S[4]} present
echo "absent breaks the streak (expect 0): $($P -c "select count(*) from point_awards where player_id='$KID' and rule_key='streak'")"
$P -c "delete from session_attendance where session_id='${S[4]}' and player_id='$KID'"
echo "deleting a check-in removes its points (expect 40): $($P -c "select sum(points) from point_awards where player_id='$KID'")"
echo "coach gives effort (expect uuid): $(as $C "select give_points('$KID','effort','Worked hard');" | grep -c -E '^[0-9a-f-]{36}$' | sed 's/1/uuid/')"
echo "same reason twice a day refused (expect already given today): $(as $C "select give_points('$KID','effort');" | grep -o 'already given today' || echo none)"
echo "auto rule can't be given (expect refused): $(as $C "select give_points('$KID','check_in');" | grep -o 'switched-off' || echo none)"
echo "volunteer of other team can't give (expect not allowed): $(as $V "select give_points('$KID','kindness');" | grep -o 'not allowed' || echo none)"
echo "family can't give (expect not allowed): $(as $F "select give_points('$KID','kindness');" | grep -o 'not allowed' || echo none)"
echo "direct insert blocked (expect denied): $(as $A "insert into point_awards (player_id, rule_key, points, source_ref) values ('$KID','effort',5,'x');" | grep -o 'permission denied' || echo none)"
echo "coach can't change rules (expect 0): $(as $C "with u as (update point_rules set points=99 where key='effort' returning 1) select count(*) from u;")"
as $A "update point_rules set active=false where key='kindness';" >/dev/null
echo "switched-off rule refused (expect refused): $(as $A "select give_points('$KID','kindness');" | grep -o 'switched-off' || echo none)"
as $A "update point_rules set active=true where key='kindness'; update point_rules set points=50 where key='player_of_day';" >/dev/null
as $A "select give_points('$KID','player_of_day');" >/dev/null
echo "admin's new value used (expect 50): $($P -c "select points from point_awards where player_id='$KID' and rule_key='player_of_day'")"
echo "family sees own child total (expect t): $(as $F "select (player_points('$KID')->>'total')::int = $EARLIER + 40 + 5 + 50;")"
echo "other family sees nothing (expect null): $(as $E "select coalesce(player_points('$KID')::text,'null');")"
echo "board sees nothing in team list (expect 0): $(as $B "select count(*) from team_points();")"
echo "coach sees team totals (expect t): $(as $C "select total = earlier + earned from team_points('$U14') where player_id='$KID';")"
AW=$($P -c "select id from point_awards where player_id='$KID' and rule_key='effort'")
CK=$($P -c "select id from point_awards where player_id='$KID' and rule_key='check_in' limit 1")
echo "admin can't remove another's? admin can (expect t): $(as $A "select remove_points('$AW');")"
echo "check-in points can't be removed by hand (expect not allowed): $(as $A "select remove_points('$CK');" | grep -o 'not allowed' || echo none)"
echo "legacy session check-ins give no points (expect 0): $($P -c "select count(*) from point_awards a join sessions s on s.id=a.session_id where s.source='legacy'")"
$P -c "update point_rules set points=20 where key='player_of_day'; delete from point_awards where player_id='$KID'; delete from sessions where id in ('${S[0]}','${S[1]}','${S[2]}','${S[3]}','${S[4]}')"
