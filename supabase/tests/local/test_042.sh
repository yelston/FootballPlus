#!/bin/bash
# President's Challenge report. Run after test_041.sh on the fpt database.
P="psql -h /tmp/pg -p 5499 -U postgres -d fpt -q -At"
DIR=$(cd "$(dirname "$0")/../.." && pwd)
$P -v ON_ERROR_STOP=1 -f "$DIR/migrations/042_presidents_challenge_report.sql" >/dev/null || exit 1
as(){ $P <<SQL 2>&1 | grep -v '^$' | grep -v '^CONTEXT' | grep -v '^DETAIL' | tail -1
set role authenticated; select set_config('request.jwt.claim.sub','$1',false) \g /dev/null
$2
SQL
}
A=00000000-0000-0000-0000-00000000000a; B=00000000-0000-0000-0000-00000000000b; C=00000000-0000-0000-0000-00000000000c
F=00000000-0000-0000-0000-0000000000ff
U14=11111111-1111-1111-1111-111111111111
KID=$($P -c "select player_id from family_links where family_user_id='$F' and status='confirmed' limit 1")
OTHER=$($P -c "select id from players where id <> '$KID' order by id limit 1")
OLD=$($P -c "select id from players where id not in ('$KID','$OTHER') order by id limit 1")
$P -c "delete from survey_responses; delete from surveys; delete from player_champions"
$P -c "update players set dob = date '2020-06-01' where id in ('$KID','$OTHER','$OLD')"
$P -c "insert into player_champions (player_id, active, start_date) values ('$KID', true, date '2030-08-15'), ('$OTHER', false, date '2030-08-15'), ('$OLD', true, date '2029-01-10')"
$P -c "update player_champions set ended_on = date '2030-10-31' where player_id='$OTHER'"
# Sessions in the range: 2 training, 1 study; one outside the range.
mk(){ $P -c "insert into sessions (team_id, type, session_date, starts_at, ends_at, status, source) values ($1, '$2', date '$3', date '$3' + time '16:00', date '$3' + time '18:00', 'closed', 'app') returning id" | head -1; }
T1=$(mk "'$U14'" training 2030-09-01); T2=$(mk "'$U14'" training 2030-09-08); ST=$(mk null study 2030-09-03); OUT=$(mk "'$U14'" training 2030-07-01)
LATE=$(mk "'$U14'" training 2030-12-01)
att(){ $P -c "insert into session_attendance (session_id, player_id, status, method) values ('$1','$2','$3','coach_manual') on conflict (session_id, player_id) do update set status=excluded.status"; }
att $T1 $KID present; att $T2 $KID absent; att $ST $KID present; att $OUT $KID present
att $T1 $OTHER late; att $T2 $OTHER present
att $LATE $OLD present
# Surveys: pre 2/5, post 4/5 for KID; pre only for OTHER.
Q='[{"prompt":"Enjoy?","qtype":"scale"}]'
PRE=$(as $A "select save_survey('Pre','','pre',null,null,null,'$Q');"); POST=$(as $A "select save_survey('Post','','post',null,null,null,'$Q');")
QP=$($P -c "select id from survey_questions where survey_id='$PRE'"); QQ=$($P -c "select id from survey_questions where survey_id='$POST'")
ans(){ R=$($P -c "insert into survey_responses (survey_id, player_id, answered_as, submitted_at) values ('$1','$2','parent', timestamp '$4') returning id" | head -1); $P -c "insert into survey_answers (response_id, question_id, scale_value) values ('$R','$3',$5)"; }
ans $PRE $KID $QP '2030-08-20 10:00' 2; ans $POST $KID $QQ '2030-12-10 10:00' 4; ans $PRE $OTHER $QP '2030-08-20 10:00' 3
R=$(as $A "select presidents_challenge_report(date '2030-08-01', date '2030-12-31');")
j(){ echo "$R" | python3 -c "import json,sys; d=json.load(sys.stdin); print($1)"; }
echo "champions in range, started, left, on end date (expect 3 2 1 2): $(j "d['champions']['in_range'],d['champions']['started_in_range'],d['champions']['left_in_range'],d['champions']['on_end_date']" | tr -d '(),')"
echo "training records/attended/children/rate (expect 5 4 3 80.0): $(j "d['training']['records'],d['training']['attended'],d['training']['children'],d['training']['rate']" | tr -d '(),')"
echo "study records/attended (expect 1 1): $(j "d['study']['records'],d['study']['attended']" | tr -d '(),')"
echo "surveys both/pre/post/improved (expect 1 2.0 4.0 1): $(j "d['surveys']['both'],d['surveys']['pre_average'],d['surveys']['post_average'],d['surveys']['improved']" | tr -d '(),')"
echo "pre answered, post answered (expect 2 1): $(j "d['surveys']['pre_answered'],d['surveys']['post_answered']" | tr -d '(),')"
echo "retention: started a year before, still flagged, came lately (expect 1 1 1): $(j "d['retention']['started_a_year_before'],d['retention']['still_flagged'],d['retention']['came_in_last_60_days']" | tr -d '(),')"
echo "age bands (expect 10 to 11: 3): $(j "d['champions']['by_age']")"
echo "narrow range Sep only (expect training 4 records): $(as $A "select presidents_challenge_report(date '2030-09-01', date '2030-09-30')->'training'->>'records';")"
echo "coach refused (expect not allowed): $(as $C "select presidents_challenge_report(current_date-30, current_date);" | grep -o 'not allowed' || echo none)"
echo "board refused (expect not allowed): $(as $B "select presidents_challenge_report(current_date-30, current_date);" | grep -o 'not allowed' || echo none)"
echo "backwards dates refused (expect pick a start): $(as $A "select presidents_challenge_report(current_date, current_date-30);" | grep -o 'pick a start' || echo none)"
echo "anon can't call (expect denied): $($P -c "set role anon; select presidents_challenge_report(current_date-1, current_date);" 2>&1 | grep -o 'permission denied' | head -1)"
$P -c "delete from survey_responses; delete from surveys; delete from player_champions; delete from session_attendance where session_id in ('$T1','$T2','$ST','$OUT','$LATE'); delete from sessions where id in ('$T1','$T2','$ST','$OUT','$LATE')"
