#!/bin/bash
# Pre/post surveys. Run after test_039.sh on the fpt database.
P="psql -h /tmp/pg -p 5499 -U postgres -d fpt -q -At"
DIR=$(cd "$(dirname "$0")/../.." && pwd)
$P -v ON_ERROR_STOP=1 -f "$DIR/migrations/040_surveys.sql" >/dev/null 2>&1 || { $P -v ON_ERROR_STOP=1 -f "$DIR/migrations/040_surveys.sql"; exit 1; }
$P -v ON_ERROR_STOP=1 -f "$DIR/migrations/040_surveys.sql" >/dev/null 2>&1 || exit 1   # runs twice safely
as(){ $P <<SQL 2>&1 | grep -v '^$' | grep -v '^CONTEXT' | grep -v '^DETAIL' | tail -1
set role authenticated; select set_config('request.jwt.claim.sub','$1',false) \g /dev/null
$2
SQL
}
A=00000000-0000-0000-0000-00000000000a; B=00000000-0000-0000-0000-00000000000b
C=00000000-0000-0000-0000-00000000000c; F=00000000-0000-0000-0000-0000000000ff; E=00000000-0000-0000-0000-0000000000ee
U14=11111111-1111-1111-1111-111111111111; U10=22222222-2222-2222-2222-222222222222
$P -c "delete from survey_responses; delete from surveys"
KID=$($P -c "select player_id from family_links where family_user_id='$F' and status='confirmed' limit 1")
$P -c "delete from player_teams where \"playerId\"='$KID'; insert into player_teams (\"playerId\",\"teamId\") values ('$KID','$U14')"
$P -c "update players set dob = current_date - interval '10 years' where id='$KID'"
Q='[{"prompt":"How much do you enjoy football?","qtype":"scale"},{"prompt":"Do you feel safe at training?","qtype":"yesno"},{"prompt":"Anything else?","qtype":"text","required":false}]'
echo "coach can't build (expect not allowed): $(as $C "select save_survey('Pre','',  'pre', null, null, null, '$Q');" | grep -o 'not allowed' || echo none)"
echo "no questions refused (expect add at least): $(as $A "select save_survey('Pre','','pre',null,null,null,'[]');" | grep -o 'add at least' || echo none)"
S=$(as $A "select save_survey('Start of season','Tell us how it is going','pre',null,null,null,'$Q');")
echo "admin builds (expect uuid): $([[ $S =~ ^[0-9a-f-]{36}$ ]] && echo uuid || echo $S)"
S10=$(as $A "select save_survey('U10 only','','other','$U10',null,null,'$Q');")
echo "draft hidden from family (expect 0): $(as $F "select count(*) from family_surveys();")"
as $A "select set_survey_status('$S','open'); select set_survey_status('$S10','open');" >/dev/null
echo "open survey shown, other team's not (expect 1): $(as $F "select count(*) from family_surveys();")"
echo "under 13 = parent answers (expect parent): $(as $F "select answer_as from family_surveys();")"
$P -c "update players set dob = current_date - interval '14 years' where id='$KID'"
echo "13+ = player answers (expect player): $(as $F "select answer_as from family_surveys();")"
echo "family reads questions (expect 3): $(as $F "select count(*) from survey_questions_for('$S','$KID');")"
echo "other family can't read questions (expect 0): $(as $E "select count(*) from survey_questions_for('$S','$KID');")"
echo "family can't read tables (expect 0 0): $(as $F "select count(*) from surveys;") $(as $F "select count(*) from survey_questions;")"
Q1=$($P -c "select id from survey_questions where survey_id='$S' and position=1"); Q2=$($P -c "select id from survey_questions where survey_id='$S' and position=2"); Q3=$($P -c "select id from survey_questions where survey_id='$S' and position=3")
echo "missing required refused (expect please answer): $(as $F "select submit_survey('$S','$KID','{\"$Q1\":4}');" | grep -o 'please answer' || echo none)"
echo "bad scale refused (expect pick 1 to 5): $(as $F "select submit_survey('$S','$KID','{\"$Q1\":9,\"$Q2\":true}');" | grep -o 'pick 1 to 5' || echo none)"
echo "nothing saved after a refusal (expect 0): $($P -c "select count(*) from survey_responses")"
echo "other family can't submit (expect not allowed): $(as $E "select submit_survey('$S','$KID','{\"$Q1\":4,\"$Q2\":true}');" | grep -o 'not allowed' || echo none)"
R=$(as $F "select submit_survey('$S','$KID','{\"$Q1\":4,\"$Q2\":true,\"$Q3\":\"Love it\"}');")
echo "family submits (expect uuid): $([[ $R =~ ^[0-9a-f-]{36}$ ]] && echo uuid || echo $R)"
echo "answered as player (expect player): $($P -c "select answered_as from survey_responses where id='$R'")"
echo "twice refused (expect already answered): $(as $F "select submit_survey('$S','$KID','{\"$Q1\":4,\"$Q2\":true}');" | grep -o 'already answered' || echo none)"
echo "family sees it answered (expect t): $(as $F "select answered from family_surveys();")"
echo "family can't read responses (expect denied): $(as $F "select count(*) from survey_responses;" | grep -o 'permission denied' || echo none)"
echo "results (expect 1 4.00 [0,0,0,1,0] 1 Love it): $(as $A "select survey_results('$S')->>'responses';") $(as $A "select survey_results('$S')->'questions'->0->>'average';") $(as $A "select survey_results('$S')->'questions'->0->>'counts';") $(as $A "select survey_results('$S')->'questions'->1->>'yes';") $(as $A "select survey_results('$S')->'questions'->2->'texts'->>0;")"
echo "coach can't see results (expect empty): [$(as $C "select survey_results('$S');")]"
echo "overview (expect 1|1): $(as $A "select responses||'|'||reach from surveys_overview() where id='$S';")"
echo "questions locked once answered (expect locked): $(as $A "select save_survey('Start','','pre',null,null,null,'[{\"prompt\":\"New\",\"qtype\":\"scale\"}]','$S');" | grep -o 'locked' || echo none)"
echo "title can still change (expect uuid): $(as $A "select save_survey('Start of season 2027','','pre',null,null,null,'$Q','$S');" | grep -Eo '^[0-9a-f-]{36}$' >/dev/null && echo uuid)"
echo "can't go back to draft (expect already answered): $(as $A "select set_survey_status('$S','draft');" | grep -o 'already answered' || echo none)"
as $A "select set_survey_status('$S','closed');" >/dev/null
echo "closed survey hidden (expect 0): $(as $F "select count(*) from family_surveys();")"
echo "board sees nothing (expect 0): $(as $B "select count(*) from surveys_overview();")"
echo "anon can't call (expect denied): $($P -c "set role anon; select family_surveys();" 2>&1 | grep -o 'permission denied' | head -1)"
$P -c "delete from survey_responses; delete from surveys"
