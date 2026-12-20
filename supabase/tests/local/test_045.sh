#!/bin/bash
# Value stories. Run after test_044.sh on the fpt database.
P="psql -h /tmp/pg -p 5499 -U postgres -d fpt -q -At"
DIR=$(cd "$(dirname "$0")/../.." && pwd)
$P -v ON_ERROR_STOP=1 -f "$DIR/migrations/045_value_stories.sql" >/dev/null 2>&1 || { $P -v ON_ERROR_STOP=1 -f "$DIR/migrations/045_value_stories.sql"; exit 1; }
$P -v ON_ERROR_STOP=1 -f "$DIR/migrations/045_value_stories.sql" >/dev/null 2>&1 || exit 1   # runs twice safely
as(){ $P <<SQL 2>&1 | grep -v '^$' | grep -v '^CONTEXT' | grep -v '^DETAIL' | grep -v '^NOTICE' | tail -1
set role authenticated; select set_config('request.jwt.claim.sub','$1',false) \g /dev/null
$2
SQL
}
err(){ $P -c "set role authenticated; select set_config('request.jwt.claim.sub','$1',false); $2" 2>&1 | grep -o "$3" | head -1; }
A=00000000-0000-0000-0000-00000000000a; B=00000000-0000-0000-0000-00000000000b; C=00000000-0000-0000-0000-00000000000c
F=00000000-0000-0000-0000-0000000000ff; E=00000000-0000-0000-0000-0000000000ee
KID=$($P -c "select player_id from family_links where family_user_id='$F' and status='confirmed' limit 1")
$P -c "delete from point_awards where rule_key='story'; delete from story_reads; delete from value_stories; delete from push_outbox; delete from push_subscriptions"

echo "coach can't write (expect not allowed): $(err $C "select save_story(null,'T','Respect','Body',null,null,null,null,null,null);" 'not allowed')"
S1=$(as $A "select save_story(null,'The lost boot','Kindness','Sam found a boot...',null,null,'What would you do?','What did Sam do?',array['Kept it','Gave it back','  ',null],1);")
echo "admin writes story with question, blanks dropped (expect 2): $($P -c "select array_length(choices,1) from value_stories where id='$S1'")"
S2=$(as $A "select save_story(null,'Turn up on time','Discipline','Being early...',null,null,null,null,null,null);")
echo "one answer refused (expect add at least 2): $(err $A "select save_story(null,'X',null,'B',null,null,null,'Q?',array['only'],0);" 'add at least 2')"
echo "bad image url refused (expect violates): $(err $A "select save_story(null,'X',null,'B','http://x',null,null,null,null,null);" 'violates')"
echo "family can't see drafts (expect 0 0): $(as $F "select count(*) from family_stories();") $(as $F "select count(*) from story_to_read('$S1');")"
as $F "select save_push_subscription('https://push.example/f','k','a');" >/dev/null
as $A "select set_story_status('$S1','published');" >/dev/null; as $A "select set_story_status('$S2','published');" >/dev/null
echo "family sees 2 stories (expect 2): $(as $F "select count(*) from family_stories();")"
echo "publish queues one push per family (expect 2 New story: The lost boot): $($P -c "select count(*) from push_outbox where dedupe_key like 'story:%'") $($P -c "select title from push_outbox where dedupe_key='story:$S1:$F'")"
echo "story to read hides the answer (expect question, 2 choices, 5 pts): $(as $F "select question||' '||array_length(choices,1)||' '||points from story_to_read('$S1');")"
echo "staff table read, family table read (expect 2 0): $(as $C "select count(*) from value_stories;") $(as $F "select count(*) from value_stories;")"
echo "other family can't read for this child (expect not allowed): $(err $E "select read_story('$S1','$KID',1);" 'not allowed')"
echo "read without answer: no points (expect read 0): $(as $F "select (r->>'result')||' '||(r->>'points') from read_story('$S1','$KID') r;")"
echo "wrong answer (expect wrong 0): $(as $F "select (r->>'result')||' '||(r->>'points') from read_story('$S1','$KID',0) r;")"
echo "right answer (expect correct 5): $(as $F "select (r->>'result')||' '||(r->>'points') from read_story('$S1','$KID',1) r;")"
echo "again: no double points (expect correct 0, total 5): $(as $F "select (r->>'result')||' '||(r->>'points') from read_story('$S1','$KID',1) r;"), $($P -c "select sum(points) from point_awards where rule_key='story' and player_id='$KID'")"
echo "no-question story: read gives points (expect read 5): $(as $F "select (r->>'result')||' '||(r->>'points') from read_story('$S2','$KID') r;")"
echo "family list shows done (expect 2): $(as $F "select count(*) from family_stories() where done;")"
echo "overview (expect 1|1 2): $(as $C "select readers||'|'||answered from stories_overview() where id='$S1';") $(as $C "select sum(readers) from stories_overview();")"
echo "board can't see overview (expect 0): $(as $B "select count(*) from stories_overview();")"
echo "question locked once answered (expect question already answered): $(err $A "select save_story('$S1','The lost boot','Kindness','Sam...',null,null,null,'New?',array['a','b'],0);" 'question already answered')"
echo "text still editable (expect uuid): $(as $A "select save_story('$S1','The lost boot!','Kindness','Sam found...',null,null,null,'What did Sam do?',array['Kept it','Gave it back'],1);" | grep -cE '^[0-9a-f-]{36}$')"
$P -c "update point_rules set active=false where key='story'"
S3=$(as $A "select save_story(null,'Teamwork','Teamwork','...',null,null,null,null,null,null);"); as $A "select set_story_status('$S3','published');" >/dev/null
echo "rule off: no points (expect read 0): $(as $F "select (r->>'result')||' '||(r->>'points') from read_story('$S3','$KID') r;")"
$P -c "update point_rules set active=true where key='story'"
as $A "select set_story_status('$S3','archived');" >/dev/null
echo "archived hidden from family (expect 2): $(as $F "select count(distinct story_id) from family_stories();")"
echo "anon blocked (expect denied): $($P -c "set role anon; select * from family_stories();" 2>&1 | grep -o 'permission denied' | head -1)"
$P -c "delete from point_awards where rule_key='story'; delete from story_reads; delete from value_stories; delete from push_outbox; delete from push_subscriptions"
