#!/bin/bash
# Home skill challenges. Run after test_038.sh on the fpt database.
P="psql -h /tmp/pg -p 5499 -U postgres -d fpt -q -At"
DIR=$(cd "$(dirname "$0")/../.." && pwd)
$P -v ON_ERROR_STOP=1 -f "$DIR/migrations/039_skill_challenges.sql" >/dev/null || exit 1
$P -v ON_ERROR_STOP=1 -f "$DIR/migrations/039_skill_challenges.sql" >/dev/null || exit 1   # runs twice safely
as(){ $P <<SQL 2>&1 | grep -v '^$' | grep -v '^CONTEXT' | tail -1
set role authenticated; select set_config('request.jwt.claim.sub','$1',false) \g /dev/null
$2
SQL
}
A=00000000-0000-0000-0000-00000000000a; B=00000000-0000-0000-0000-00000000000b
C=00000000-0000-0000-0000-00000000000c; D=00000000-0000-0000-0000-00000000000d
F=00000000-0000-0000-0000-0000000000ff; E=00000000-0000-0000-0000-0000000000ee
U14=11111111-1111-1111-1111-111111111111; U10=22222222-2222-2222-2222-222222222222
$P -c "delete from challenge_marks; delete from skill_challenges; delete from point_awards"
KID=$($P -c "select player_id from family_links where family_user_id='$F' and status='confirmed' limit 1")
$P -c "delete from player_teams where \"playerId\"='$KID'; insert into player_teams (\"playerId\",\"teamId\") values ('$KID','$U14')"
echo "volunteer can't set for another team (expect not allowed): $(as $D "select save_challenge('$U14','Juggle',null,null,10);" | grep -o 'not allowed' || echo none)"
echo "coach can't set club-wide (expect not allowed): $(as $C "select save_challenge(null,'Juggle',null,null,10);" | grep -o 'not allowed' || echo none)"
CH=$(as $C "select save_challenge('$U14','10 keepy-uppies','Left and right foot','https://youtu.be/x',25);")
echo "coach sets own team challenge (expect uuid): $([[ $CH =~ ^[0-9a-f-]{36}$ ]] && echo uuid || echo $CH)"
CLUB=$(as $A "select save_challenge(null,'Wall passes','50 in a row',null,15);")
U10C=$(as $A "select save_challenge('$U10','U10 only',null,null,10);")
FUT=$(as $A "select save_challenge(null,'Later',null,null,10,current_date+7);")
echo "bad link refused (expect violates): $($P -c "set role authenticated; select set_config('request.jwt.claim.sub','$A',false); select save_challenge(null,'X',null,'http://bad',10);" 2>&1 | grep -o 'violates' | head -1)"
echo "family sees own team + club, not other team or future (expect 2): $(as $F "select count(*) from family_challenges('$KID');")"
echo "other family sees nothing (expect 0): $(as $E "select count(*) from family_challenges('$KID');")"
echo "family can't read tables (expect 0 0): $(as $F "select count(*) from skill_challenges;") $(as $F "select count(*) from challenge_marks;")"
echo "family marks done (expect done_at_home): $(as $F "select mark_challenge_done('$CH','$KID');")"
echo "other family can't mark (expect not allowed): $(as $E "select mark_challenge_done('$CLUB','$KID');" | grep -o 'not allowed' || echo none)"
echo "can't mark other team's challenge (expect isn't open): $(as $F "select mark_challenge_done('$U10C','$KID');" | grep -o "isn't open" || echo none)"
echo "can't mark future challenge (expect isn't open): $(as $F "select mark_challenge_done('$FUT','$KID');" | grep -o "isn't open" || echo none)"
echo "coach sees it waiting (expect 1): $(as $C "select count(*) from challenges_waiting();")"
echo "family can't check (expect not allowed): $(as $F "select check_challenge('$CH','$KID');" | grep -o 'not allowed' || echo none)"
echo "coach checks (expect checked): $(as $C "select check_challenge('$CH','$KID');")"
echo "points given (expect 25): $($P -c "select sum(points) from point_awards where player_id='$KID' and rule_key='skill_challenge'")"
echo "checking twice gives no extra (expect checked 25): $(as $C "select check_challenge('$CH','$KID');") $($P -c "select sum(points) from point_awards where player_id='$KID' and rule_key='skill_challenge'")"
echo "family can't untick once checked (expect already checked): $(as $F "select mark_challenge_done('$CH','$KID',false);" | grep -o 'already checked' || echo none)"
echo "family sees it as checked (expect checked): $(as $F "select status from family_challenges('$KID') where id='$CH';")"
echo "coach checks club challenge without home mark (expect checked): $(as $C "select check_challenge('$CLUB','$KID');")"
echo "remove_points can't take challenge points (expect not allowed): $(as $C "select remove_points(id) from point_awards where player_id='$KID' and rule_key='skill_challenge' limit 1;" | grep -o 'not allowed' || echo none)"
echo "coach unchecks (expect done_at_home, 25): $(as $C "select check_challenge('$CLUB','$KID',false);") $($P -c "select sum(points) from point_awards where player_id='$KID' and rule_key='skill_challenge'")"
echo "volunteer can't check U14 player (expect not allowed): $(as $D "select check_challenge('$CLUB','$KID');" | grep -o 'not allowed' || echo none)"
echo "overview counts (expect 0|1 1|0): $(as $C "select waiting||'|'||checked from challenges_overview() where id='$CH';") $(as $C "select waiting||'|'||checked from challenges_overview() where id='$CLUB';")"
echo "challenge players for club challenge on U14 (expect t): $(as $C "select count(*)>=1 from challenge_players('$CLUB','$U14');")"
echo "board sees nothing (expect 0 0): $(as $B "select count(*) from challenges_overview();") $(as $B "select count(*) from challenges_waiting();")"
echo "direct insert blocked (expect denied): $(as $A "insert into challenge_marks (challenge_id, player_id, status) values ('$CLUB','$KID','checked');" | grep -o 'permission denied' || echo none)"
echo "anon can't call (expect denied): $($P -c "set role anon; select family_challenges('$KID');" 2>&1 | grep -o 'permission denied' | head -1)"
as $A "select save_challenge(null,'Wall passes','50 in a row',null,15,null,null,false,'$CLUB');" >/dev/null
echo "switched-off challenge hidden from family (expect 1): $(as $F "select count(*) from family_challenges('$KID');")"
$P -c "delete from challenge_marks; delete from skill_challenges; delete from point_awards"
