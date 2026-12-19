#!/bin/bash
# Coach reviews. Run after test_034.sh on the fpt database.
P="psql -h /tmp/pg -p 5499 -U postgres -d fpt -q -At"
DIR=$(cd "$(dirname "$0")/../.." && pwd)
$P -c "update players set \"coachSummary\"='Great lad' where id=(select \"playerId\" from player_teams where \"teamId\"='11111111-1111-1111-1111-111111111111' order by \"playerId\" limit 1)" >/dev/null
$P -f "$DIR/migrations/035_coach_reviews.sql" >/dev/null 2>&1 || $P -f "$DIR/migrations/035_coach_reviews.sql"
$P -f "$DIR/migrations/035_coach_reviews.sql" >/dev/null 2>&1   # runs twice safely
as(){ $P <<SQL 2>&1 | grep -v '^$' | grep -v '^CONTEXT' | tail -1
set role authenticated; select set_config('request.jwt.claim.sub','$1',false) \g /dev/null
$2
SQL
}
A=00000000-0000-0000-0000-00000000000a; B=00000000-0000-0000-0000-00000000000b
C=00000000-0000-0000-0000-00000000000c; V=00000000-0000-0000-0000-00000000000d; F=00000000-0000-0000-0000-0000000000ff
U14P=$($P -c "select \"playerId\" from player_teams where \"teamId\"='11111111-1111-1111-1111-111111111111' order by \"playerId\" limit 1")
U10P=$($P -c "select \"playerId\" from player_teams where \"teamId\"='22222222-2222-2222-2222-222222222222' and \"playerId\" not in (select \"playerId\" from player_teams where \"teamId\"='11111111-1111-1111-1111-111111111111') limit 1")
echo "old summary kept once as a review (expect 1): $($P -c "select count(*) from player_reviews where player_id='$U14P' and summary='Great lad'")"
R1=$(as $C "select save_player_review('$U14P','Quick feet','Left foot','Doing well');")
echo "coach reviews own team player (expect uuid): $([[ $R1 =~ ^[0-9a-f-]{36}$ ]] && echo uuid || echo $R1)"
echo "profile columns show latest (expect Quick feet|Left foot|Doing well|t): $($P -c "select strengths||'|'||\"developmentFocus\"||'|'||\"coachSummary\"||'|'||(\"reviewDate\"=(now() at time zone 'Asia/Singapore')::date) from players where id='$U14P'")"
echo "coach can't review other team (expect not allowed): $(as $C "select save_player_review('$U10P','x',null,null);")"
echo "volunteer can't review (expect not allowed): $(as $V "select save_player_review('$U10P','x',null,null);")"
echo "family can't review (expect not allowed): $(as $F "select save_player_review('$U14P','x',null,null);")"
echo "empty review refused (expect error): $(as $A "select save_player_review('$U14P',' ',null,'');" | grep -o 'write at least one' || echo none)"
echo "future date refused (expect error): $(as $A "select save_player_review('$U14P','x',null,null,current_date+5);" | grep -o 'last year' || echo none)"
echo "admin reviews anyone (expect uuid): $(as $A "select save_player_review('$U10P','Brave',null,null);" | grep -c -E '^[0-9a-f-]{36}$' | sed 's/1/uuid/')"
echo "coach edits own review (expect same id): $([[ $(as $C "select save_player_review('$U14P','Quicker feet','Left foot','Doing well',null,'$R1');") == $R1 ]] && echo same)"
R2=$($P -c "select id from player_reviews where player_id='$U10P' limit 1")
echo "coach can't edit admin's review (expect not allowed): $(as $C "select save_player_review('$U10P','x',null,null,null,'$R2');" | grep -o 'not allowed' || echo none)"
echo "direct insert blocked (expect denied): $(as $A "insert into player_reviews (player_id, summary) values ('$U14P','x');" | grep -o 'permission denied' || echo none)"
echo "board can't read reviews (expect 0): $(as $B "select count(*) from player_reviews;")"
echo "family can't read reviews (expect 0): $(as $F "select count(*) from player_reviews;")"
echo "volunteer reads reviews (expect 3): $(as $V "select count(*) from player_reviews;")"
echo "status: reviewed player not due (expect f): $(as $C "select due from review_status() where player_id='$U14P' limit 1;")"
echo "status: coach sees own team as mine (expect t): $(as $C "select bool_or(my_team) from review_status() where team_id='11111111-1111-1111-1111-111111111111';")"
OTHER=$($P -c "select \"playerId\" from player_teams where \"teamId\"='11111111-1111-1111-1111-111111111111' and \"playerId\"<>'$U14P' limit 1")
echo "status: never reviewed is due (expect t): $(as $C "select due from review_status() where player_id='$OTHER' limit 1;")"
$P -c "update player_reviews set review_date=current_date-200 where id='$R1'; delete from player_reviews where player_id='$U14P' and id<>'$R1'"
echo "status: 200 days old is due at 6 months (expect t): $(as $C "select due from review_status() where player_id='$U14P' limit 1;")"
echo "coach can't change the setting (expect 0 rows): $(as $C "with u as (update app_settings set review_every_months=12 returning 1) select count(*) from u;")"
as $A "update app_settings set review_every_months=12;" >/dev/null
echo "status: not due at 12 months (expect f): $(as $C "select due from review_status() where player_id='$U14P' limit 1;")"
echo "board sees no status (expect 0): $(as $B "select count(*) from review_status();")"
echo "history shows writer and who can change (expect Coach|t): $(as $C "select coalesce(reviewer_name,'?')||'|'||can_change from player_review_history('$U14P') limit 1;")"
echo "family sees no history (expect 0): $(as $F "select count(*) from player_review_history('$U14P');")"
echo "coach deletes own review (expect t): $(as $C "select delete_player_review('$R1');")"
echo "reviewDate cleared after last review deleted (expect null): $($P -c "select coalesce(\"reviewDate\"::text,'null') from players where id='$U14P'")"
$P -c "update app_settings set review_every_months=6; delete from player_reviews"
