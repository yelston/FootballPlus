#!/bin/bash
# Shared check-in code: who can read the key. Run after test_021.sh on the fpt database.
P="psql -h /tmp/pg -p 5499 -U postgres -d fpt -q -At"
as(){ $P <<SQL 2>&1 | grep -v '^$' | tail -1
set role authenticated; select set_config('request.jwt.claim.sub','$1',false) \g /dev/null
$2
SQL
}
C=00000000-0000-0000-0000-00000000000c; F=00000000-0000-0000-0000-0000000000ff; V=00000000-0000-0000-0000-00000000000d
echo "one row: $($P -c 'select count(*) from checkin_settings')"
echo "coach gets key: $(as $C "select length(secret_hex)||' '||interval_seconds from get_checkin_key();")"
echo "volunteer on a team gets key: $(as $V "select length(secret_hex)||' '||interval_seconds from get_checkin_key();")"
echo "same key for both: $([ "$(as $C 'select secret_hex from get_checkin_key();')" = "$(as $V 'select secret_hex from get_checkin_key();')" ] && echo yes || echo no)"
echo "family gets key (expect error): $(as $F "select * from get_checkin_key();")"
echo "family reads table (expect error): $(as $F "select count(*) from checkin_settings;")"
echo "coach reads table directly (expect error): $(as $C "select count(*) from checkin_settings;")"
