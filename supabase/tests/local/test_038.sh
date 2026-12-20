#!/bin/bash
# Rewards catalogue. Run after test_037.sh on the fpt database.
P="psql -h /tmp/pg -p 5499 -U postgres -d fpt -q -At"
DIR=$(cd "$(dirname "$0")/../.." && pwd)
$P -v ON_ERROR_STOP=1 -f "$DIR/migrations/038_rewards_catalogue.sql" >/dev/null 2>&1 || $P -v ON_ERROR_STOP=1 -f "$DIR/migrations/038_rewards_catalogue.sql" || exit 1
$P -f "$DIR/migrations/038_rewards_catalogue.sql" >/dev/null 2>&1   # runs twice safely
as(){ $P <<SQL 2>&1 | grep -v '^$' | grep -v '^CONTEXT' | tail -1
set role authenticated; select set_config('request.jwt.claim.sub','$1',false) \g /dev/null
$2
SQL
}
A=00000000-0000-0000-0000-00000000000a; B=00000000-0000-0000-0000-00000000000b
C=00000000-0000-0000-0000-00000000000c; F=00000000-0000-0000-0000-0000000000ff; E=00000000-0000-0000-0000-0000000000ee
U14=11111111-1111-1111-1111-111111111111
$P -c "delete from reward_requests; delete from rewards; delete from point_awards; delete from team_goals"
KID=$($P -c "select player_id from family_links where family_user_id='$F' and status='confirmed' limit 1")
$P -c "delete from player_teams where \"playerId\"='$KID'; insert into player_teams (\"playerId\",\"teamId\") values ('$KID','$U14')"
EARLIER=$($P -c "select earlier_points('$KID')")
as $C "select give_points('$KID','player_of_day');" >/dev/null   # +20
BAL0=$((EARLIER + 20))
echo "coach can't add rewards (expect not allowed): $(as $C "select save_reward('Ball',null,null,10,null);" | grep -o 'not allowed' || echo none)"
CHEAP=$(as $A "select save_reward('Water bottle','FP bottle','Sponsor Co',15,1);")
DEAR=$(as $A "select save_reward('FAS match tickets',null,null,$((BAL0 + 100)),null);")
echo "admin adds rewards (expect uuid): $([[ $CHEAP =~ ^[0-9a-f-]{36}$ ]] && echo uuid || echo $CHEAP)"
echo "family reads catalogue (expect 2): $(as $F "select count(*) from rewards;")"
echo "balance before (expect t): $(as $F "select (player_points('$KID')->>'balance')::int = $BAL0;")"
echo "not enough points refused (expect not enough points): $(as $F "select request_reward('$DEAR','$KID');" | grep -o 'not enough points' || echo none)"
R1=$(as $F "select request_reward('$CHEAP','$KID','Blue please');")
echo "family asks for reward (expect uuid): $([[ $R1 =~ ^[0-9a-f-]{36}$ ]] && echo uuid || echo $R1)"
echo "points held, total unchanged (expect t t): $(as $F "select (player_points('$KID')->>'balance')::int = $BAL0 - 15, (player_points('$KID')->>'total')::int = $BAL0;" | tr '|' ' ')"
echo "stock taken (expect 0): $($P -c "select stock from rewards where id='$CHEAP'")"
echo "none left refused (expect none left): $(as $A "select request_reward('$CHEAP','$KID');" | grep -o 'none left' || echo none)"
echo "other family can't ask for this child (expect not allowed): $(as $E "select request_reward('$DEAR','$KID');" | grep -o 'not allowed' || echo none)"
echo "family can't approve (expect not allowed): $(as $F "select update_reward_request('$R1','approved');" | grep -o 'not allowed' || echo none)"
echo "coach can't approve (expect not allowed): $(as $C "select update_reward_request('$R1','approved');" | grep -o 'not allowed' || echo none)"
echo "family cancels while waiting (expect cancelled): $(as $F "select update_reward_request('$R1','cancelled');")"
echo "points and stock back (expect t 1): $(as $F "select (player_points('$KID')->>'balance')::int = $BAL0;") $($P -c "select stock from rewards where id='$CHEAP'")"
R2=$(as $F "select request_reward('$CHEAP','$KID');")
echo "admin approves (expect approved): $(as $A "select update_reward_request('$R2','approved');")"
echo "family can't cancel once approved (expect not allowed): $(as $F "select update_reward_request('$R2','cancelled');" | grep -o 'not allowed' || echo none)"
echo "admin marks given (expect given): $(as $A "select update_reward_request('$R2','given');")"
echo "spent stays spent (expect t): $(as $F "select (player_points('$KID')->>'spent')::int = 15;")"
echo "family sees own requests only (expect 2 0): $(as $F "select count(*) from reward_requests_list();") $(as $E "select count(*) from reward_requests_list();")"
echo "family can't read requests table (expect 0): $(as $F "select count(*) from reward_requests;")"
echo "direct insert blocked (expect denied): $(as $A "insert into reward_requests (reward_id, player_id, cost) values ('$CHEAP','$KID',0);" | grep -o 'permission denied' || echo none)"
echo "board sees nothing (expect 0): $(as $B "select count(*) from reward_requests_list();")"
as $A "select save_reward('Water bottle','FP bottle','Sponsor Co',15,5,false,'$CHEAP');" >/dev/null
echo "switched-off reward refused (expect isn't available): $(as $F "select request_reward('$CHEAP','$KID');" | grep -o "isn't available" || echo none)"
$P -c "delete from reward_requests; delete from rewards; delete from point_awards"
