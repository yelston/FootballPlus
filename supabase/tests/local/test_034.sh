#!/bin/bash
# League classification round. Run after test_033.sh on the fpt database.
P="psql -h /tmp/pg -p 5499 -U postgres -d fpt -q -At"
DIR=$(cd "$(dirname "$0")/../.." && pwd)
$P -f "$DIR/migrations/034_league_classification.sql" >/dev/null 2>&1
as(){ $P <<SQL 2>&1 | grep -v '^$' | tail -1
set role authenticated; select set_config('request.jwt.claim.sub','$1',false) \g /dev/null
$2
SQL
}
A=00000000-0000-0000-0000-00000000000a; C=00000000-0000-0000-0000-00000000000c
$P -c "delete from league_matches; delete from league_teams; update leagues set pitches=4, game_minutes=15, gap_minutes=5, day_start='14:00'"
L=$($P -c "select id from leagues limit 1")
for g in U8 U10 U12; do for i in 1 2 3 4 5 6 7 8; do
  $P -c "insert into league_teams (league_id, age_group, club, team_name, manager_name, manager_phone, consent_confirmed, status) values ('$L','$g','Club $i','$g Team $i','M','91234567',true,'approved')"
done; done
echo "coach can't draw (expect not allowed): $(as $C "select league_draw_pools('$L','U10');")"
echo "draw U8 U10 U12 (expect 8 8 8): $(as $A "select league_draw_pools('$L','U8')||' '||league_draw_pools('$L','U10')||' '||league_draw_pools('$L','U12');")"
echo "pools of 4 (expect 6 groups of 4): $($P -c "select count(*)||' groups of '||min(n) from (select age_group, pool, count(*) n from league_teams group by 1,2) x")"
echo "make fixtures (expect 48): $(as $A "select league_make_classification('$L');")"
echo "each team 3 pool games, each pair once (expect t t): $($P -c "select bool_and(n=3) from (select t, count(*) n from (select home_team_id t from league_matches where stage='pool' union all select away_team_id from league_matches where stage='pool') x group by t) y")" "$($P -c "select count(*)=count(distinct least(home_team_id::text,away_team_id::text)||greatest(home_team_id::text,away_team_id::text)) from league_matches where stage='pool'")"
echo "no team twice at one kick-off (expect 0): $($P -c "select count(*) from (select kickoff, t, count(*) from (select kickoff, home_team_id t from league_matches where stage='pool' union all select kickoff, away_team_id from league_matches where stage='pool') x group by 1,2 having count(*)>1) y")"
echo "no pitch double-booked (expect 0): $($P -c "select count(*) from (select kickoff, pitch from league_matches group by 1,2 having count(*)>1) x")"
echo "placement after pool games (expect t): $($P -c "select bool_and(p.kickoff > (select max(kickoff) from league_matches q where q.age_group=p.age_group and q.stage='pool')) from league_matches p where stage='placement'")"
echo "day runs 14:00 to (expect <= 17:45): $($P -c "select min(kickoff)||' to '||max(kickoff) from league_matches")"
echo "placement labels (expect 1st Pool A v 1st Pool B): $($P -c "select home_label||' v '||away_label from league_matches where stage='placement' and placement_for=1 limit 1")"
echo "make twice refused (expect error): $(as $A "select league_make_classification('$L');")"
# play all U10 pool games: home team wins 1-0 except seeds decide
$P -c "select 1" >/dev/null
for id in $($P -c "select m.id from league_matches m join league_teams h on h.id=m.home_team_id join league_teams a on a.id=m.away_team_id where m.age_group='U10' and m.stage='pool'"); do
  as $A "select league_record_result('$id', (select case when h.pool_seed < a.pool_seed then 2 else 0 end from league_matches m join league_teams h on h.id=m.home_team_id join league_teams a on a.id=m.away_team_id where m.id='$id'), (select case when h.pool_seed < a.pool_seed then 0 else 2 end from league_matches m join league_teams h on h.id=m.home_team_id join league_teams a on a.id=m.away_team_id where m.id='$id'));" >/dev/null
done
echo "U10 table top of A has 9 pts (expect 9): $(as $A "select points from league_pool_table('$L') where age_group='U10' and pool='A' and pos=1;")"
echo "placement teams filled (expect 4): $($P -c "select count(*) from league_matches where age_group='U10' and stage='placement' and home_team_id is not null and away_team_id is not null")"
echo "1st v 1st is the seed-1 teams (expect t): $($P -c "select (select pool_seed from league_teams where id=home_team_id)=1 and (select pool_seed from league_teams where id=away_team_id)=1 from league_matches where age_group='U10' and placement_for=1")"
P1=$($P -c "select id from league_matches where age_group='U10' and placement_for=1")
echo "placement draw needs a winner (expect error): $(as $A "select league_record_result('$P1',1,1);")"
AW=$($P -c "select away_team_id from league_matches where id='$P1'")
echo "draw with penalties winner (expect saved): $(as $A "select league_record_result('$P1',1,1,'$AW');")"
echo "winner 1st, Division 1 (expect 1 1): $($P -c "select final_position||' '||division from league_teams where id='$AW'")"
P7=$($P -c "select id from league_matches where age_group='U10' and placement_for=7")
as $A "select league_record_result('$P7',0,3);" >/dev/null
echo "7th-8th game: loser 8th, Division 2 (expect 8 2): $($P -c "select final_position||' '||division from league_teams where id=(select home_team_id from league_matches where id='$P7')")"
echo "coach can't enter results (expect not allowed): $(as $C "select league_record_result('$P7',1,0);")"
echo "coach can't read matches (expect 0): $(as $C "select count(*) from league_matches;")"
echo "clear (expect 48): $(as $A "select league_clear_classification('$L');")"
# odd pools: 6 teams -> 3 + 3, every pair once, 3 placement games
$P -c "delete from league_teams"
for i in 1 2 3 4 5 6; do
  $P -c "insert into league_teams (league_id, age_group, club, team_name, manager_name, manager_phone, consent_confirmed, status) values ('$L','U8','Club $i','U8 Team $i','M','91234567',true,'approved')"
done
as $A "select league_draw_pools('$L','U8');" >/dev/null
echo "6 teams: fixtures (expect 9): $(as $A "select league_make_classification('$L');")"
echo "6 teams: distinct pool pairs (expect 6): $($P -c "select count(distinct least(home_team_id::text,away_team_id::text)||greatest(home_team_id::text,away_team_id::text)) from league_matches where stage='pool'")"
echo "6 teams: no team plays twice in a slot (expect 0): $($P -c "select count(*) from (select kickoff, t from league_matches, unnest(array[home_team_id,away_team_id]) t where t is not null group by 1,2 having count(*)>1) x")"
as $A "select league_clear_classification('$L');" >/dev/null
$P -c "delete from league_teams"
