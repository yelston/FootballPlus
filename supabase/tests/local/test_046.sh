#!/bin/bash
# Leadership badges. Run after test_045.sh on the fpt database.
P="psql -h /tmp/pg -p 5499 -U postgres -d fpt -q -At"
DIR=$(cd "$(dirname "$0")/../.." && pwd)
$P -v ON_ERROR_STOP=1 -f "$DIR/migrations/046_leadership_badges.sql" >/dev/null 2>&1 || { $P -v ON_ERROR_STOP=1 -f "$DIR/migrations/046_leadership_badges.sql"; exit 1; }
$P -v ON_ERROR_STOP=1 -f "$DIR/migrations/046_leadership_badges.sql" >/dev/null 2>&1 || exit 1   # runs twice safely
as(){ $P <<SQL 2>&1 | grep -v '^$' | grep -v '^CONTEXT' | grep -v '^DETAIL' | grep -v '^NOTICE' | tail -1
set role authenticated; select set_config('request.jwt.claim.sub','$1',false) \g /dev/null
$2
SQL
}
err(){ $P -c "set role authenticated; select set_config('request.jwt.claim.sub','$1',false); $2" 2>&1 | grep -o "$3" | head -1; }
A=00000000-0000-0000-0000-00000000000a; B=00000000-0000-0000-0000-00000000000b; C=00000000-0000-0000-0000-00000000000c
D=00000000-0000-0000-0000-00000000000d; F=00000000-0000-0000-0000-0000000000ff; E=00000000-0000-0000-0000-0000000000ee
U14=11111111-1111-1111-1111-111111111111; U10=22222222-2222-2222-2222-222222222222
TODAY=$($P -c "select (now() at time zone 'Asia/Singapore')::date")
KID=$($P -c "select player_id from family_links where family_user_id='$F' and status='confirmed' limit 1")
$P -c "delete from player_teams where \"playerId\"='$KID'; insert into player_teams (\"playerId\",\"teamId\") values ('$KID','$U14')"
YOUNG=$($P -c "select \"playerId\" from player_teams where \"teamId\"='$U10' limit 1")
$P -c "delete from point_awards where rule_key='leadership'; delete from role_log; delete from push_outbox; delete from push_subscriptions"
as $F "select save_push_subscription('https://push.example/f','k','a');" >/dev/null

echo "9 roles seeded (expect 9): $($P -c "select count(*) from leadership_roles")"
echo "volunteer can't give U14 role (expect not allowed): $(err $D "select give_role('$KID','captain','$U14');" 'not allowed')"
CAP=$(as $C "select give_role('$KID','captain','$U14');")
echo "coach makes captain (expect uuid, 20 pts): $([[ $CAP =~ ^[0-9a-f-]{36}$ ]] && echo uuid) $($P -c "select points from point_awards where source_ref='role:$CAP'")"
echo "family gets a push (expect New badge: Captain|... is now captain! +20 points.): $($P -c "select title||'|'||body from push_outbox where dedupe_key like 'role:$CAP:%'")"
echo "captain twice refused (expect already has this role): $(err $C "select give_role('$KID','captain','$U14');" 'already has this role')"
echo "buddy needs younger player (expect pick the younger player): $(err $C "select give_role('$KID','buddy','$U14');" 'pick the younger player')"
BUD=$(as $C "select give_role('$KID','buddy','$U14','$YOUNG');")
echo "buddy with younger player (expect 1): $($P -c "select count(*) from role_log where id='$BUD' and buddy_player_id='$YOUNG'")"
as $C "select give_role('$KID','young_referee',null,null,date '$TODAY'-3);" >/dev/null
as $C "select give_role('$KID','young_referee',null,null,date '$TODAY'-1);" >/dev/null
echo "future date refused (expect pick a date): $(err $C "select give_role('$KID','scorekeeper',null,null,date '$TODAY'+1);" 'pick a date')"
echo "wrong team refused (expect not on this team): $(err $A "select give_role('$KID','captain','$U10');" 'not on this team')"
echo "one-off ends same day (expect t): $($P -c "select bool_and(ended_on=started_on) from role_log where role_key='young_referee'")"
echo "badges for family (expect Captain:1:true Buddy:1:true Young referee:2:false): $(as $F "select string_agg(label||':'||times||':'||current, ' ') from player_badges('$KID');")"
echo "other family sees none (expect 0): $(as $E "select count(*) from player_badges('$KID');")"
echo "points total (expect 55): $($P -c "select sum(points) from point_awards where rule_key='leadership' and player_id='$KID'")"
echo "end captain (expect t, not current): $(as $C "select end_role('$CAP');") $(as $C "select current from player_badges('$KID') where role_key='captain';")"
echo "captain again after ending is fine (expect uuid): $(as $C "select give_role('$KID','captain','$U14');" | grep -cE '^[0-9a-f-]{36}$')"
echo "role log for team (expect 5, coach can remove own): $(as $C "select count(*) from role_log_list('$U14');") $(as $C "select bool_and(can_remove) from role_log_list('$U14');")"
echo "volunteer can't remove coach's entry (expect not allowed): $(err $D "select remove_role('$BUD');" 'not allowed')"
echo "remove takes points back (expect t 60): $(as $C "select remove_role('$BUD');") $($P -c "select sum(points) from point_awards where rule_key='leadership' and player_id='$KID'")"
echo "family can't read tables (expect 0 0): $(as $F "select count(*) from role_log;") $(as $F "select count(*) from leadership_roles;")"
echo "coach can't change roles (expect not allowed): $(err $C "select save_leadership_role(null,'Kit captain',null,false,false,5,true);" 'not allowed')"
echo "admin adds role (expect kit_captain): $(as $A "select save_leadership_role(null,'Kit captain!','Looks after the kit',false,false,5,true);")"
echo "admin switches role off, can't be given (expect unknown role): $(as $A "select save_leadership_role('kit_captain','Kit captain',null,false,false,5,false);" >/dev/null; err $C "select give_role('$KID','kit_captain');" 'unknown role')"
$P -c "update point_rules set active=false where key='leadership'"
R=$(as $C "select give_role('$KID','scorekeeper');")
echo "points rule off: role logged, no points (expect 1 0): $($P -c "select count(*) from role_log where id='$R'") $($P -c "select count(*) from point_awards where source_ref='role:$R'")"
$P -c "update point_rules set active=true where key='leadership'"
echo "admin summary (expect Captain|2|1|1): $(as $A "select label||'|'||entries||'|'||players||'|'||current_holders from leadership_summary(date '$TODAY'-30, date '$TODAY') where role_key='captain';")"
echo "coach can't see summary (expect 0): $(as $C "select count(*) from leadership_summary(date '$TODAY'-30, date '$TODAY');")"
echo "anon blocked (expect denied): $($P -c "set role anon; select * from player_badges('$KID');" 2>&1 | grep -o 'permission denied' | head -1)"
$P -c "delete from point_awards where rule_key='leadership'; delete from role_log; delete from leadership_roles where key='kit_captain'; delete from push_outbox; delete from push_subscriptions"
