#!/bin/bash
# Web push reminders. Run after test_043.sh on the fpt database.
P="psql -h /tmp/pg -p 5499 -U postgres -d fpt -q -At"
DIR=$(cd "$(dirname "$0")/../.." && pwd)
$P -v ON_ERROR_STOP=1 -f "$DIR/migrations/044_push_reminders.sql" >/dev/null 2>&1 || { $P -v ON_ERROR_STOP=1 -f "$DIR/migrations/044_push_reminders.sql"; exit 1; }
$P -v ON_ERROR_STOP=1 -f "$DIR/migrations/044_push_reminders.sql" >/dev/null 2>&1 || exit 1   # runs twice safely
as(){ $P <<SQL 2>&1 | grep -v '^$' | grep -v '^CONTEXT' | grep -v '^DETAIL' | grep -v '^NOTICE' | tail -1
set role authenticated; select set_config('request.jwt.claim.sub','$1',false) \g /dev/null
$2
SQL
}
svc(){ $P -c "set role service_role; $1" 2>&1 | grep -v '^NOTICE' | tail -1; }
A=00000000-0000-0000-0000-00000000000a; C=00000000-0000-0000-0000-00000000000c
F=00000000-0000-0000-0000-0000000000ff; E=00000000-0000-0000-0000-0000000000ee
U14=11111111-1111-1111-1111-111111111111
TODAY=$($P -c "select (now() at time zone 'Asia/Singapore')::date")
DOW=$($P -c "select extract(dow from date '$TODAY')::int")
TDOW=$($P -c "select extract(dow from date '$TODAY'+1)::int")
START=$($P -c "select to_char(least((now() at time zone 'Asia/Singapore')::time + interval '90 minutes', time '23:00'),'HH24:MI')")
KID=$($P -c "select player_id from family_links where family_user_id='$F' and status='confirmed' limit 1")
$P -c "delete from push_outbox; delete from push_subscriptions; delete from notification_prefs; delete from absence_notices; delete from team_events; delete from team_schedule"
$P -c "delete from player_teams where \"playerId\"='$KID'; insert into player_teams (\"playerId\",\"teamId\") values ('$KID','$U14')"

echo "nothing queued without a phone (expect 0): $(as $C "select save_schedule_slot('$U14',$DOW,'$START','23:59','Kallang');" >/dev/null; $P -c "select queue_reminders()" | tail -1)"
as $F "select save_push_subscription('https://push.example/abc','key1','auth1','iPhone');" >/dev/null
as $F "select save_push_subscription('https://push.example/abc','key2','auth2','iPhone');" >/dev/null
echo "family saves phone, same phone twice = 1 row (expect 1 key2): $($P -c "select count(*)||' '||max(p256dh) from push_subscriptions")"
echo "my prefs (expect t|t|t|t|1): $(as $F "select training||'|'||matches||'|'||updates||'|'||this_device||'|'||devices from my_push_prefs('https://push.example/abc');")"
echo "other login sees nothing of it (expect f|0): $(as $E "select this_device||'|'||devices from my_push_prefs('https://push.example/abc');")"
echo "can't read tables (expect denied): $(as $F "select count(*) from push_subscriptions;" | grep -o 'permission denied' || echo none)"
echo "can't queue directly (expect denied): $(as $F "select queue_push('$F','updates','x','y','/','k');" | grep -o 'permission denied' || echo none)"
echo "can't claim batch (expect denied): $(as $A "select count(*) from claim_push_batch(10);" | grep -o 'permission denied' || echo none)"
echo "anon can't save (expect denied): $($P -c "set role anon; select save_push_subscription('https://x','a','b');" 2>&1 | grep -o 'permission denied' | head -1)"

echo "training in ~90 min queued (expect 1): $($P -c "select queue_reminders()" | tail -1)"
echo "message reads (expect Training today|...Kallang...): $($P -c "select title||'|'||body from push_outbox where category='training'")"
echo "second run adds nothing (expect 0): $($P -c "select queue_reminders()" | tail -1)"

M=$(as $C "select save_team_event('$U14','match',date '$TODAY'+1,'09:00','11:00',null,'Lions FC','Jurong');")
$P -c "update app_settings set match_reminder_hour = 6"
H=$($P -c "select extract(hour from now() at time zone 'Asia/Singapore')::int")
if [ "$H" -ge 6 ]; then
  echo "match tomorrow queued after reminder hour (expect Match tomorrow|...v Lions FC at 9am, Jurong.): $($P -c "select queue_reminders()" >/dev/null; $P -c "select title||'|'||body from push_outbox where category='matches'")"
else
  echo "match tomorrow waits until reminder hour (expect 0): $($P -c "select queue_reminders()" | tail -1)"
fi
$P -c "update app_settings set match_reminder_hour = 18"
X=$(as $C "select save_team_event('$U14','cancelled',date '$TODAY'+1);")
as $C "select save_schedule_slot('$U14',$TDOW,'16:00','18:00','Kallang');" >/dev/null
echo "cancelled tomorrow queued (expect No training tomorrow): $($P -c "select queue_reminders()" >/dev/null; $P -c "select title from push_outbox where dedupe_key like 'cancel:%'")"

$P -c "delete from push_outbox"
as $F "select report_absence('$KID','$U14',date '$TODAY','sick');" >/dev/null
echo "no training reminder after 'can't come' (expect 0): $($P -c "select queue_reminders()" >/dev/null; $P -c "select count(*) from push_outbox where category='training' and dedupe_key like 'training:%'")"
as $F "select cancel_absence('$KID','$U14',date '$TODAY');" >/dev/null

$P -c "delete from push_outbox"
as $F "select set_push_prefs(false, true, true);" >/dev/null
echo "training turned off (expect 0): $($P -c "select queue_reminders()" >/dev/null; $P -c "select count(*) from push_outbox where category='training'")"
as $F "select set_push_prefs(true, true, true);" >/dev/null

# Updates as they happen
$P -c "delete from push_outbox"
R=$($P -c "insert into rewards (title, cost) values ('Water bottle', 1) returning id" | head -1)
Q=$($P -c "insert into reward_requests (reward_id, player_id, cost) values ('$R','$KID',1) returning id" | head -1)
$P -c "update reward_requests set status='approved' where id='$Q'"
echo "reward approved (expect Reward approved|... can collect \"Water bottle\"...): $($P -c "select title||'|'||body from push_outbox where dedupe_key like 'reward:%'")"
CH=$($P -c "insert into skill_challenges (title, points) values ('Keepy-uppy x10', 15) returning id" | head -1)
$P -c "insert into challenge_marks (challenge_id, player_id, status) values ('$CH','$KID','done_at_home')"
echo "done at home only: no push (expect 0): $($P -c "select count(*) from push_outbox where dedupe_key like 'challenge:%'")"
$P -c "update challenge_marks set status='checked', checked_at=now() where challenge_id='$CH' and player_id='$KID'"
echo "coach saw it (expect Skill challenge done!|...+15 points.): $($P -c "select title||'|'||body from push_outbox where dedupe_key like 'challenge:%'")"
SV=$($P -c "insert into surveys (title, status) values ('Season check', 'draft') returning id" | head -1)
$P -c "update surveys set status='open' where id='$SV'"
echo "survey opens: one per family (expect 1): $($P -c "select count(*) from push_outbox where dedupe_key like 'survey:%'")"
as $C "select save_push_subscription('https://push.example/coach','k','a','Android');" >/dev/null
AL=$($P -c "insert into player_alerts (player_id, team_id, assigned_to, missed_count) values ('$KID','$U14','$C',2) returning id" | head -1)
echo "coach gets follow-up (expect 1): $($P -c "select count(*) from push_outbox where user_id='$C' and dedupe_key='alert:$AL'")"

# Sending
N=$($P -c "select count(*) from push_outbox where sent_at is null")
echo "service claims all waiting, one row per phone (expect $N): $(svc "select count(*) from claim_push_batch(100);")"
echo "claimed again within 5 min: nothing (expect 0): $(svc "select count(*) from claim_push_batch(100);")"
IDS=$($P -c "select string_agg(id::text, ',') from push_outbox where user_id='$F'")
CID=$($P -c "select id from push_outbox where user_id='$C'")
svc "select finish_push_batch(array[$IDS]::bigint[], array[$CID]::bigint[], array['https://push.example/coach'], 'boom');" >/dev/null
echo "finish: family sent, coach phone gone, error kept (expect 0 1 boom): $($P -c "select count(*) from push_outbox where user_id='$F' and sent_at is null") $($P -c "select count(*) from push_subscriptions") $($P -c "select last_error from push_outbox where id=$CID")"
echo "admin overview (expect 1|0|1): $(as $A "select family_logins||'|'||staff_logins||'|'||phones from push_overview();")"
echo "coach can't see overview (expect 0 rows): $(as $C "select count(*) from push_overview();")"
echo "test push: once a minute (expect t 1): $(as $F "select send_test_push();") $(as $F "select send_test_push();" >/dev/null; $P -c "select count(*) from push_outbox where dedupe_key like 'test:%'")"
echo "coach can't change settings (expect not allowed): $(as $C "select set_push_settings('https://x.app/api/push/send',3,18);" | grep -o 'not allowed' || echo none)"
echo "admin sets url (expect https://x.app/api/push/send|2|19): $(as $A "select set_push_settings('https://x.app/api/push/send',2,19);" >/dev/null; as $A "select push_send_url||'|'||training_reminder_hours||'|'||match_reminder_hour from push_overview();")"
echo "bad url refused (expect violates): $($P -c "set role authenticated; select set_config('request.jwt.claim.sub','$A',false); select set_push_settings('http://x',3,18);" 2>&1 | grep -o violates | head -1)"
as $A "select set_push_settings('',3,18);" >/dev/null
as $F "select remove_push_subscription('https://push.example/abc');" >/dev/null
echo "family turns phone off (expect 0): $($P -c "select count(*) from push_subscriptions")"
echo "kick with no url is quiet (expect empty): $($P -c "select kick_push_send()")"

$P -c "delete from player_alerts where id='$AL'; delete from surveys where id='$SV'; delete from challenge_marks where challenge_id='$CH'; delete from skill_challenges where id='$CH'; delete from reward_requests where id='$Q'; delete from rewards where id='$R'; delete from push_outbox; delete from push_subscriptions; delete from notification_prefs; delete from absence_notices; delete from team_events; delete from team_schedule"
