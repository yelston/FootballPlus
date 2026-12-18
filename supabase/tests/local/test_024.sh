#!/bin/bash
# Parent mode PIN. Run after test_023.sh on the fpt database.
P="psql -h /tmp/pg -p 5499 -U postgres -d fpt -q -At"
F=00000000-0000-0000-0000-0000000000ff
S1=aaaaaaaa-0000-0000-0000-000000000001   # parent's phone
S2=aaaaaaaa-0000-0000-0000-000000000002   # child's phone, same login
# as <user> <session> <sql>
as(){ $P <<SQL 2>&1 | grep -v '^$' | tail -1
set role authenticated; select set_config('request.jwt.claim.sub','$1',false) \g /dev/null
select set_config('request.jwt.claims','{"sub":"$1","session_id":"$2"}',false) \g /dev/null
$3
SQL
}
$P -c "update family_accounts set parent_pin_hash=null, pin_failed_count=0, pin_locked_until=null where user_id='$F'; delete from parent_unlocks; delete from auth.sessions;
insert into auth.sessions (id,user_id,created_at) values ('$S1','$F',now()-interval '1 hour'),('$S2','$F',now()-interval '1 hour');"
CODE=$($P -c "select join_code from teams where id='22222222-2222-2222-2222-222222222222'")
echo "no PIN yet, status (expect f|t): $(as $F $S1 "select has_pin||'|'||unlocked from parent_mode_status();")"
echo "no PIN yet, can add child: $(as $F $S1 "select status from join_team('$CODE','Ben','Lim','2016-05-05','parent','v1');")"
echo "bad PIN format (expect error): $(as $F $S1 "select set_parent_pin('12a4');")"
as $F $S1 "select set_parent_pin('123456');" >/dev/null
echo "stored hashed (expect no plain PIN): $($P -c "select parent_pin_hash not like '%123456%' and parent_pin_hash like '\$2%|6' from family_accounts where user_id='$F'")"
echo "parent phone unlocked after setting, length 6: $(as $F $S1 "select unlocked||'|'||pin_length from parent_mode_status();")"
echo "child phone locked (expect f): $(as $F $S2 "select unlocked from parent_mode_status();")"
echo "child phone adds child (expect error): $(as $F $S2 "select status from join_team('$CODE','Cal','Lim','2017-05-05','parent','v1');")"
echo "child phone changes PIN (expect error): $(as $F $S2 "select set_parent_pin('0000');")"
echo "child phone reads hash (expect error): $(as $F $S2 "select parent_pin_hash from family_accounts;")"
echo "wrong PIN: $(as $F $S2 "select result||' left='||attempts_left from verify_parent_pin('000000');")"
echo "right PIN: $(as $F $S2 "select result from verify_parent_pin('123456');") -> unlocked $(as $F $S2 "select unlocked from parent_mode_status();")"
as $F $S2 "select lock_parent_mode();" >/dev/null
echo "after lock (expect f): $(as $F $S2 "select unlocked from parent_mode_status();") parent phone still (expect t): $(as $F $S1 "select unlocked from parent_mode_status();")"
for i in 1 2 3 4; do as $F $S2 "select 1 from verify_parent_pin('111111');" >/dev/null; done
echo "5th wrong (expect locked): $(as $F $S2 "select result from verify_parent_pin('111111');")"
echo "right PIN while locked (expect locked): $(as $F $S2 "select result from verify_parent_pin('123456');")"
echo "forgot PIN, old sign-in (expect error): $(as $F $S2 "select reset_parent_pin('4321');")"
$P -c "update auth.sessions set created_at=now() where id='$S2'"
echo "forgot PIN, fresh sign-in: $(as $F $S2 "select reset_parent_pin('4321'); select unlocked||'|'||pin_length||'|'||coalesce(locked_until::text,'none') from parent_mode_status();")"
echo "expired unlock (expect f): $($P -c "update parent_unlocks set expires_at=now()-interval '1 minute' where session_id='$S2'") $(as $F $S2 "select unlocked from parent_mode_status();")"
echo "staff (no family row) status rows (expect 0): $(as 00000000-0000-0000-0000-00000000000c $S1 "select count(*) from parent_mode_status();")"
echo "join_team_unchecked not callable (expect error): $(as $F $S1 "select * from join_team_unchecked('$CODE','D','L','2015-01-01','parent','v1');")"
