#!/bin/bash
# Team goals. Run after test_036.sh on the fpt database.
P="psql -h /tmp/pg -p 5499 -U postgres -d fpt -q -At"
DIR=$(cd "$(dirname "$0")/../.." && pwd)
$P -v ON_ERROR_STOP=1 -f "$DIR/migrations/037_team_goals.sql" >/dev/null 2>&1 || $P -v ON_ERROR_STOP=1 -f "$DIR/migrations/037_team_goals.sql" || exit 1
$P -f "$DIR/migrations/037_team_goals.sql" >/dev/null 2>&1   # runs twice safely
as(){ $P <<SQL 2>&1 | grep -v '^$' | grep -v '^CONTEXT' | tail -1
set role authenticated; select set_config('request.jwt.claim.sub','$1',false) \g /dev/null
$2
SQL
}
A=00000000-0000-0000-0000-00000000000a; B=00000000-0000-0000-0000-00000000000b
C=00000000-0000-0000-0000-00000000000c; V=00000000-0000-0000-0000-00000000000d
F=00000000-0000-0000-0000-0000000000ff; E=00000000-0000-0000-0000-0000000000ee
U14=11111111-1111-1111-1111-111111111111; U10=22222222-2222-2222-2222-222222222222
$P -c "delete from team_goals; delete from point_awards"
KID=$($P -c "select player_id from family_links where family_user_id='$F' and status='confirmed' limit 1")
$P -c "delete from player_teams where \"playerId\"='$KID'; insert into player_teams (\"playerId\",\"teamId\") values ('$KID','$U14')"
G=$(as $C "select save_team_goal('$U14','New balls for the U8s','10 new balls',30);")
echo "coach sets goal for own team (expect uuid): $([[ $G =~ ^[0-9a-f-]{36}$ ]] && echo uuid || echo $G)"
echo "coach can't set goal for other team (expect not allowed): $(as $C "select save_team_goal('$U10','x',null,30);" | grep -o 'not allowed' || echo none)"
echo "coach can't set club-wide goal (expect not allowed): $(as $C "select save_team_goal(null,'x',null,30);" | grep -o 'not allowed' || echo none)"
echo "volunteer of U10 sets U10 goal (expect uuid): $(as $V "select save_team_goal('$U10','Cones',null,50);" | grep -c -E '^[0-9a-f-]{36}$' | sed 's/1/uuid/')"
echo "family can't set goals (expect not allowed): $(as $F "select save_team_goal('$U14','x',null,30);" | grep -o 'not allowed' || echo none)"
echo "target under 10 refused (expect error): $(as $A "select save_team_goal(null,'x',null,5);" | grep -o 'at least 10' || echo none)"
CG=$(as $A "select save_team_goal(null,'Club kit fund',null,1000);")
as $C "select give_points('$KID','effort');" >/dev/null
echo "points count toward team goal (expect 5 active): $(as $C "select points||' '||status from team_goals_progress() where id='$G';")"
as $C "select give_points('$KID','player_of_day');" >/dev/null
as $C "select give_points('$KID','kindness');" >/dev/null
echo "reaching target marks achieved (expect 30 achieved): $(as $C "select points||' '||status from team_goals_progress() where id='$G';")"
echo "club-wide goal counts everyone (expect 30): $(as $A "select points from team_goals_progress() where id='$CG';")"
echo "U10 goal unaffected (expect 0): $(as $A "select points from team_goals_progress() where team_name='U10';")"
echo "raising target reopens (expect active): $(as $C "select save_team_goal(null,'New balls for the U8s','10 new balls',100,null,'$G'); select status from team_goals where id='$G';")"
echo "family sees own team + club goals, not U10 (expect 2): $(as $F "select count(*) from team_goals_progress();")"
echo "other family sees none (expect 0): $(as $E "select count(*) from team_goals_progress();")"
echo "board sees none (expect 0): $(as $B "select count(*) from team_goals_progress();")"
echo "family can't read table (expect 0): $(as $F "select count(*) from team_goals;")"
echo "direct insert blocked (expect denied): $(as $A "insert into team_goals (title,target_points) values ('x',10);" | grep -o 'permission denied' || echo none)"
echo "coach can't cancel club goal (expect not allowed): $(as $C "select cancel_team_goal('$CG');" | grep -o 'not allowed' || echo none)"
echo "coach cancels own goal (expect t): $(as $C "select cancel_team_goal('$G');")"
echo "cancelled hidden from family (expect 1): $(as $F "select count(*) from team_goals_progress();")"
$P -c "delete from team_goals; delete from point_awards"
