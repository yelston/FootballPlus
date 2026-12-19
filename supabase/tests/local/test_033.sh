#!/bin/bash
# League team registration. Run after test_032.sh on the fpt database.
P="psql -h /tmp/pg -p 5499 -U postgres -d fpt -q -At"
DIR=$(cd "$(dirname "$0")/../.." && pwd)
$P -f "$DIR/migrations/033_league_registration.sql" >/dev/null
as(){ $P <<SQL 2>&1 | grep -v '^$' | tail -1
set role authenticated; select set_config('request.jwt.claim.sub','$1',false) \g /dev/null
$2
SQL
}
anon(){ $P <<SQL 2>&1 | grep -v '^$' | tail -1
set role anon;
$1
SQL
}
A=00000000-0000-0000-0000-00000000000a; C=00000000-0000-0000-0000-00000000000c
$P -c "delete from league_teams"
CODE=$($P -c "select registration_code from leagues where name='Champions Football League 2027'")
SQUAD='[{"first_name":"Aiden","last_initial":"t","birth_year":2016},{"first_name":"Mei","last_initial":"L","birth_year":2017}]'
echo "league seeded once (expect 1): $($P -c "select count(*) from leagues")"
echo "anon sees sign-up info (expect Champions Football League 2027|t): $(anon "select league_name||'|'||is_open from league_signup_info('$CODE');")"
echo "bad code shows nothing (expect 0): $(anon "select count(*) from league_signup_info('NOPE1234');")"
echo "no consent refused (expect error): $(anon "select league_register_team('$CODE','U10','Club A','Club A U10','Sam','91234567',null,false,'$SQUAD');")"
echo "bad age group refused (expect error): $(anon "select league_register_team('$CODE','U99','Club A','Club A U10','Sam','91234567',null,true,'$SQUAD');")"
TOKEN=$(anon "select league_register_team('$CODE','U10','Club A','Club A U10','Sam','91234567','sam@example.com',true,'$SQUAD');")
echo "anon registers (expect a token): $([[ $TOKEN =~ ^[0-9a-f-]{36}$ ]] && echo token)"
echo "squad saved, initial upper-cased (expect 2 T): $($P -c "select count(*)||' '||max(last_initial) filter (where first_name='Aiden') from league_players")"
echo "count shows on sign-up page (expect 1): $(anon "select group_counts->>'U10' from league_signup_info('$CODE');")"
echo "anon can't read tables (expect denied): $(anon "select count(*) from league_teams;")"
echo "manager reads own team (expect Club A U10 2): $(anon "select (league_my_team('$TOKEN')->>'team_name')||' '||jsonb_array_length(league_my_team('$TOKEN')->'players');")"
echo "wrong token shows nothing (expect empty): [$(anon "select league_my_team(gen_random_uuid());")]"
echo "manager edits squad (expect 3): $(anon "select league_update_my_team('$TOKEN','Club A U10','Sam','91234567',null,'[{\"first_name\":\"A\",\"last_initial\":\"B\",\"birth_year\":2016},{\"first_name\":\"C\",\"last_initial\":\"D\",\"birth_year\":2016},{\"first_name\":\"E\",\"last_initial\":\"F\",\"birth_year\":2017}]');")"
echo "admin sees team (expect 1): $(as $A "select count(*) from league_teams;")"
echo "coach sees nothing (expect 0): $(as $C "select count(*) from league_teams;")"
echo "admin approves (expect approved): $(as $A "update league_teams set status='approved' returning status;")"
$P -c "update leagues set registration_closes_on=current_date-1"
echo "closed: no new teams (expect error closed): $(anon "select league_register_team('$CODE','U8','Club B','Club B U8','Jo','91234567',null,true,'[]');")"
echo "closed: no edits (expect error closed): $(anon "select league_update_my_team('$TOKEN','x','Sam','91234567',null,'[]');")"
$P -c "update leagues set registration_closes_on='2027-01-08'"
echo "too many players refused (expect error): $(anon "select league_register_team('$CODE','U8','Club B','Club B U8','Jo','91234567',null,true,(select jsonb_agg(jsonb_build_object('first_name','P'||i,'last_initial','X','birth_year',2018)) from generate_series(1,26) i));")"
$P -c "delete from league_teams"
