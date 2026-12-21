#!/bin/bash
# League match-day tools. Run after test_047.sh on the fpt database.
P="psql -h /tmp/pg -p 5499 -U postgres -d fpt -q -At"
DIR=$(cd "$(dirname "$0")/../.." && pwd)
$P -v ON_ERROR_STOP=1 -f "$DIR/migrations/048_league_match_day.sql" >/dev/null 2>&1 || { $P -v ON_ERROR_STOP=1 -f "$DIR/migrations/048_league_match_day.sql"; exit 1; }
$P -v ON_ERROR_STOP=1 -f "$DIR/migrations/048_league_match_day.sql" >/dev/null 2>&1 || exit 1   # runs twice safely
as(){ $P <<SQL 2>&1 | grep -v '^$' | grep -v '^CONTEXT' | grep -v '^DETAIL' | grep -v '^NOTICE' | grep -v '^PL/pgSQL' | tail -1
set role authenticated; select set_config('request.jwt.claim.sub','$1',false) \g /dev/null
$2
SQL
}
anon(){ $P -c "set role anon; $1" 2>&1 | grep -v '^$' | grep -v '^CONTEXT' | grep -v '^DETAIL' | grep -v '^PL/pgSQL' | grep -v '^SQL' | head -1; }
A=00000000-0000-0000-0000-00000000000a; C=00000000-0000-0000-0000-00000000000c; F=00000000-0000-0000-0000-0000000000ff
TODAY=$($P -c "select (now() at time zone 'Asia/Singapore')::date")
KID=$($P -c "select player_id from family_links where family_user_id='$F' and status='confirmed' limit 1")
$P -c "delete from point_awards where source_ref like 'cfl:%'; delete from league_matches; delete from league_teams; update leagues set pitches=4, game_minutes=15, gap_minutes=5, day_start='14:00', part1_dates='{}', part2_dates='{}'"
L=$($P -c "select id from leagues limit 1")
RT=$($P -c "select referee_token from leagues where id='$L'")
for i in 1 2 3 4 5 6 7 8; do
  $P -c "insert into league_teams (league_id, age_group, club, team_name, manager_name, manager_phone, consent_confirmed, status) values ('$L','U10','Club $i','U10 Team $i','M','91234567',true,'approved')"
done
# Squads: 5 players a team; team 1's first player is the FP kid.
$P -c "insert into league_players (league_team_id, first_name, last_initial, birth_year) select t.id, 'P'||g||substr(t.team_name,10), 'X', 2016 from league_teams t, generate_series(1,5) g"
$P -c "update league_players set first_name=(select \"firstName\" from players where id='$KID'), last_initial=upper(left((select \"lastName\" from players where id='$KID'),1)), birth_year=(select extract(year from dob)::int from players where id='$KID') where id=(select lp.id from league_players lp join league_teams t on t.id=lp.league_team_id where t.team_name='U10 Team 1' order by first_name limit 1)"
echo "link FP players (expect 1): $(as $A "select league_link_fp_players('$L');")"

# Classification through the refactored result function, then divisions.
as $A "select league_draw_pools('$L','U10');" >/dev/null
as $A "select league_make_classification('$L');" >/dev/null
for id in $($P -c "select id from league_matches where stage='pool'"); do as $A "select league_record_result('$id',1,0);" >/dev/null; done
echo "placement filled via admin (expect 4): $($P -c "select count(*) from league_matches where stage='placement' and home_team_id is not null")"
for id in $($P -c "select id from league_matches where stage='placement'"); do as $A "select league_record_result('$id',2,1);" >/dev/null; done
echo "divisions set (expect 4 4): $($P -c "select count(*) filter (where division=1)||' '||count(*) filter (where division=2) from league_teams")"

echo "no dates yet (expect add the Part 1 match days): $(as $A "select league_make_part('$L',1);" | grep -o 'add the Part 1 match days')"
echo "coach can't set dates (expect not allowed): $(as $C "select league_set_part_dates('$L',1,array[date '$TODAY']);" | grep -o 'not allowed')"
echo "3 match days (expect 3): $(as $A "select league_set_part_dates('$L',1,array[date '$TODAY', date '$TODAY'+7, date '$TODAY'+14, date '$TODAY']);")"
echo "Part 1 fixtures, 2 divisions (expect 24): $(as $A "select league_make_part('$L',1);")"
echo "each pair home and away (expect t): $($P -c "select bool_and(n=1) and count(*)=24 from (select home_team_id, away_team_id, count(*) n from league_matches where stage='division' group by 1,2) x")"
echo "each team 6 games, 3 home (expect t): $($P -c "select bool_and(n=6 and h=3) from (select t, count(*) n, count(*) filter (where home) h from (select home_team_id t, true home from league_matches where stage='division' union all select away_team_id, false from league_matches where stage='division') x group by t) y")"
echo "8 games a day (expect 8 8 8): $($P -c "select string_agg(n::text,' ' order by d) from (select match_date d, count(*) n from league_matches where stage='division' group by 1) x")"
echo "no team twice at one time (expect 0): $($P -c "select count(*) from (select match_date, kickoff, t from league_matches, unnest(array[home_team_id,away_team_id]) t where stage='division' group by 1,2,3 having count(*)>1) x")"
echo "no pitch double-booked (expect 0): $($P -c "select count(*) from (select match_date, kickoff, pitch from league_matches where stage='division' group by 1,2,3 having count(*)>1) x")"
echo "make twice refused (expect already exist): $(as $A "select league_make_part('$L',1);" | grep -o 'already exist')"

# A game today, between team 1 (FP kid) and another Division 1 team.
KT=$($P -c "select lp.league_team_id from league_players lp where player_id='$KID'")
G=$($P -c "select m.id from league_matches m where stage='division' and m.home_team_id='$KT' order by match_date, kickoff limit 1")
$P -c "update league_matches set match_date='$TODAY' where id='$G'"
HT=$($P -c "select home_team_id from league_matches where id='$G'"); AT=$($P -c "select away_team_id from league_matches where id='$G'")
HTOK=$($P -c "select edit_token from league_teams where id='$HT'"); ATOK=$($P -c "select edit_token from league_teams where id='$AT'")
OTOK=$($P -c "select edit_token from league_teams where id not in ('$HT','$AT') limit 1")
HP=$($P -c "select array_agg(id)::text from (select id from league_players where league_team_id='$HT' order by first_name limit 4) x")
echo "rota: set referee (expect t): $(as $A "select league_update_match('$G', null, null, null, 'Sam R');")"
echo "home manager ticks 4 (expect 4): $(anon "select league_save_sheet('$G','$HT','$HP'::uuid[],'$HTOK');")"
echo "home manager can't tick away team (expect only the team manager): $(anon "select league_save_sheet('$G','$AT','{}'::uuid[],'$HTOK');" | grep -o 'only the team manager')"
echo "other team's link can't (expect only the team manager): $(anon "select league_save_sheet('$G','$HT','{}'::uuid[],'$OTOK');" | grep -o 'only the team manager')"
echo "players from other squads refused (expect squad): $(anon "select league_save_sheet('$G','$HT',array['$($P -c "select id from league_players where league_team_id='$AT' limit 1")'::uuid],'$HTOK');" | grep -o 'squad')"
echo "referee link result (expect saved): $(anon "select league_ref_result('$RT','$G',3,1);")"
echo "team link can't enter results (expect can't change): $(anon "select league_ref_result('$HTOK','$G',3,1);" | grep -o "can't change")"
echo "home coach scores away team (expect t): $(anon "select league_save_character('$G','$AT',null,4,5,3,'$HTOK');")"
echo "home coach can't score own team (expect coaches score the other team): $(anon "select league_save_character('$G','$HT',null,4,5,3,'$HTOK');" | grep -o 'coaches score the other team')"
echo "referee scores both (expect t t): $(anon "select league_save_character('$G','$HT',null,5,5,5,'$RT');") $(anon "select league_save_character('$G','$AT',null,3,3,3,'$RT');")"
echo "out of range refused (expect 1 to 5): $(anon "select league_save_character('$G','$HT',null,6,5,5,'$RT');" | grep -o '1 to 5')"
KLP=$($P -c "select id from league_players where player_id='$KID'")
NOTON=$($P -c "select id from league_players where league_team_id='$HT' order by first_name desc limit 1")
echo "home coach can't pick own player (expect other team's coach): $(anon "select league_pick_potd('$G','$HT','$KLP','$HTOK');" | grep -o "other team's coach")"
echo "away coach must pick from sheet (expect team sheet): $(anon "select league_pick_potd('$G','$HT','$NOTON','$ATOK');" | grep -o 'team sheet')"
KIDTEAM=$($P -c "select league_team_id from league_players where id='$KLP'")
if [ "$KIDTEAM" = "$HT" ]; then
  echo "away coach picks FP kid (expect t, 20 points): $(anon "select league_pick_potd('$G','$HT','$KLP','$ATOK');") $($P -c "select coalesce(sum(points),0) from point_awards where player_id='$KID' and rule_key='player_of_day' and source_ref like 'cfl:%'")"
  OTHER=$($P -c "select id from league_players where league_team_id='$HT' and id<>'$KLP' and id = any('$HP'::uuid[]) limit 1")
  echo "change pick moves points (expect 0): $(anon "select league_pick_potd('$G','$HT','$OTHER','$ATOK');" >/dev/null; $P -c "select count(*) from point_awards where player_id='$KID' and source_ref like 'cfl:%'")"
  anon "select league_pick_potd('$G','$HT','$KLP','$ATOK');" >/dev/null
else
  echo "SKIP: kid's team not home in today's first game ($KIDTEAM vs $HT)"
fi
echo "team link sees its games (expect >=1 home): $(anon "select jsonb_array_length(league_team_games('$HTOK')->'games')||' '||(league_team_games('$HTOK')->'games'->0->>'me');")"
echo "referee sees today's games (expect 8 or 9): $(anon "select jsonb_array_length(league_ref_games('$RT')->'games');")"
echo "bad token sees nothing (expect null): $(anon "select coalesce(league_team_games(gen_random_uuid())::text,'null');")"
FUT=$($P -c "select id from league_matches where stage='division' and match_date=date '$TODAY'+14 limit 1")
FT=$($P -c "select home_team_id from league_matches where id='$FUT'"); FTOK=$($P -c "select edit_token from league_teams where id='$FT'")
echo "link closed 2 weeks ahead (expect only the team manager): $(anon "select league_save_sheet('$FUT','$FT','{}'::uuid[],'$FTOK');" | grep -o 'only the team manager')"
echo "admin can any day (expect 0): $(as $A "select league_save_sheet('$FUT','$FT','{}'::uuid[]);")"

echo "division table: winner 3 pts (expect 3): $(as $A "select (select (x->>'points') from jsonb_array_elements(league_tables('$L')->'divisions') x where x->>'team_id'='$HT' and (x->>'part')='1');")"
echo "character: away team avg (expect 3.50): $(as $A "select (select (x->>'overall') from jsonb_array_elements(league_tables('$L')->'character') x where x->>'team_id'='$AT');")"
echo "public page: games, POTD first name, no team ids (expect 12+ t f): $(anon "select jsonb_array_length(league_public('$L')->'games')||' '||(league_public('$L')::text like '%\"home_potd\": \"%')||' '||(league_public('$L')->'divisions'->0 ? 'team_id');")"
echo "public page hides squads and referees (expect f f): $(anon "select (league_public('$L')::text like '%Sam R%')||' '||(league_public('$L')::text like '%91234567%');")"
echo "report (expect 1 24 1 4 Sam R): $(as $A "select r->'parts'->0->>'part', r->'parts'->0->>'games', r->'parts'->0->>'played', r->'parts'->0->>'players_present', r->'referees'->0->>'name' from league_part_report('$L') r;" | tr '|' ' ')"
echo "clear refused once played (expect already have results): $(as $A "select league_clear_part('$L',1);" | grep -o 'already have results')"
echo "coach can't read tables (expect not allowed): $(as $C "select league_tables('$L');" | grep -o 'not allowed')"
echo "anon can't call internals (expect denied): $(anon "select league_apply_result('$G',1,1,null,null);" | grep -o 'permission denied')"
echo "anon can't read sheets (expect denied): $(anon "select count(*) from league_sheets;" | grep -o 'permission denied')"
F1=$(as $A "select league_add_final('$L','$HT','$AT',date '$TODAY'+30,'15:00',1,'Final');")
echo "final draw needs winner (expect needs a winner): $(as $A "select league_record_result('$F1',1,1);" | grep -o 'needs a winner')"
$P -c "delete from point_awards where source_ref like 'cfl:%'; delete from league_matches; delete from league_players; delete from league_teams; update leagues set part1_dates='{}', part2_dates='{}'"
