#!/usr/bin/env bash
# First transition only. Run inside the PostgreSQL container, with Account and Platform
# stopped and both databases fenced from application connections. No client data leaves B.
set -euo pipefail
umask 077
cd /dev/shm
dir=$(mktemp -d platform-transfer.XXXXXXXX)
trap 'rm -rf -- "$dir"' EXIT
cd "$dir"
export PGUSER=postgres PGOPTIONS='-c statement_timeout=120000 -c lock_timeout=5000 -c timezone=UTC'
psqlq() { psql -XqAt -v ON_ERROR_STOP=1 -d "$1" "${@:2}"; }
[[ $(psqlq postgres -c "SELECT count(*) FROM pg_database WHERE datname IN ('kernel','platform') AND datconnlimit=0") == 2 ]]
[[ $(psqlq postgres -c "SELECT count(*) FROM pg_stat_activity WHERE datname IN ('kernel','platform') AND backend_type='client backend'") == 0 ]]
[[ $(psqlq platform -c "SELECT count(*) FROM platform_control.installation WHERE singleton AND transferred_at IS NULL") == 1 ]]
[[ $(psqlq postgres -c "SELECT NOT EXISTS(SELECT FROM pg_prepared_xacts
 WHERE database IN ('kernel','platform') AND gid LIKE 'rzmain1:%')") == t ]]
[[ $(psqlq platform -c 'SELECT NOT EXISTS(SELECT FROM access.account)
 AND NOT EXISTS(SELECT FROM access.main_authority_decision)
 AND NOT EXISTS(SELECT FROM access.main_erasure_evidence)
 AND EXISTS(SELECT FROM access.main_erasure_receiving WHERE partition_no=0 AND NOT singleton)
 AND NOT EXISTS(SELECT FROM core.receipt)') == t ]]
[[ $(psqlq kernel -c "SELECT count(*) FROM semantic.context WHERE kind <> 'global'") == 0 ]]
[[ $(psqlq kernel -c "SELECT count(*) FROM access.governance_bootstrap") == 1 ]]
# SDK installation and writer guards belong to the physical database.
# Never turn a transferred workflow or an unknown prefix into a fresh origin.
for database in kernel platform; do
 [[ $(psqlq "$database" -c 'SELECT core.work_history_transfer_clean()') == t ]]
done
# Never discard unsettled Main work or an agent identity reversal.
[[ $(psqlq kernel -c 'SELECT NOT EXISTS(SELECT FROM access.agent_identity_recovery)
 AND NOT EXISTS(SELECT FROM access.agent_identity_reversal_settlement)
 AND NOT EXISTS(SELECT FROM access.main_authority_decision)
 AND NOT EXISTS(SELECT FROM access.main_authority_delivery)
 AND NOT EXISTS(SELECT FROM access.main_recovery)
 AND NOT EXISTS(SELECT FROM access.main_erasure_dispatch)
 AND NOT EXISTS(SELECT FROM access.main_auth_closure_retry)
 AND NOT EXISTS(SELECT FROM access.main_erasure_receiving)
 AND NOT EXISTS(SELECT FROM access.main_erasure_evidence)
 AND NOT EXISTS(SELECT FROM access.main_lifecycle_lag)
 AND EXISTS(SELECT FROM access.main_lifecycle_scan WHERE partition_no=0 AND visit=0)
 AND NOT EXISTS(SELECT FROM access.main_lifecycle_checkpoint)
 AND NOT EXISTS(SELECT FROM access.main_lifecycle_delivery)
 AND NOT EXISTS(SELECT FROM access.effect_delivery)
 AND NOT EXISTS(SELECT FROM access.effect_delivery_home)
 AND NOT EXISTS(SELECT FROM access.organization_close_job)
 AND NOT EXISTS(SELECT FROM access.operator_fence_job)
 AND NOT EXISTS(SELECT FROM core.agent_identity_recovery_inventory)
 AND NOT EXISTS(SELECT FROM core.subject_subscription_v1)
 AND NOT EXISTS(SELECT FROM core.subject_cleanup_v1)
 AND NOT EXISTS(SELECT FROM core.subject_retention_page_v1)
 AND NOT EXISTS(SELECT FROM dbos.workflow_status)') == t ]]

# Compare column names and types before generating any COPY statement. The one legacy
# recovery table has three extra Main columns and was required to be empty above.
# Keep the Platform-only enrollment lock in its initial, disabled state.
catalog="SELECT table_schema||'.'||table_name, string_agg(column_name,',' ORDER BY column_name),
 string_agg(udt_name,',' ORDER BY column_name)
 FROM information_schema.columns c JOIN pg_tables t ON c.table_schema=t.schemaname AND c.table_name=t.tablename
 WHERE table_schema IN ('access','core','editorial','application_data')
 AND NOT (table_schema = 'core' AND starts_with(table_name, 'work_history_'))
 AND is_generated = 'NEVER' AND table_name NOT IN ('agent_identity_recovery','main_erasure_receiving') GROUP BY 1 ORDER BY 1"
psqlq kernel -c "$catalog" > original
psqlq platform -c "$catalog" > expected
grep -vE '^(core\.(subject_retention_page_v1|subject_retention_domain|subject_cleanup_v1|subject_subscription_key_v1|subject_subscription_v1|agent_identity_recovery_inventory)|access\.(agent_identity_reversal_settlement|main_authority_delivery|main_recovery|main_auth_closure_retry|main_erasure_dispatch|main_lifecycle_lag|main_lifecycle_scan|main_lifecycle_checkpoint|main_lifecycle_delivery|effect_delivery|effect_delivery_home|organization_close_job|operator_fence_job))\|' original > selected
cmp -s expected selected || { echo 'Unexpected platform schema, transfer refused' >&2; exit 1; }
printf '%s\n' 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;' > capture
printf '%s\n' 'BEGIN;' 'LOCK TABLE platform_control.installation IN ACCESS EXCLUSIVE MODE;' \
 'DO $$ BEGIN IF EXISTS(SELECT FROM platform_control.installation WHERE transferred_at IS NOT NULL) OR EXISTS(SELECT FROM access.account) THEN RAISE restrict_violation; END IF; END; $$;' > restore
# Preserve ALWAYS and REPLICA triggers as well as ordinary and internal triggers.
psqlq platform -c "SELECT format('ALTER TABLE %I.%I %s TRIGGER %I;',n.nspname,c.relname,
 CASE t.tgenabled WHEN 'A' THEN 'ENABLE ALWAYS' WHEN 'R' THEN 'ENABLE REPLICA' WHEN 'D' THEN 'DISABLE' ELSE 'ENABLE' END,t.tgname)
 FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname IN ('access','core','editorial','application_data')" > triggers
while IFS='|' read -r table columns types; do
 [[ "$table" =~ ^[a-z_]+\.[a-z0-9_]+$ && "$columns" =~ ^[a-z0-9_,]+$ ]]
 printf 'ALTER TABLE %s DISABLE TRIGGER ALL;\n' "$table" >> restore
done < expected
printf 'ALTER TABLE access.agent_identity_recovery DISABLE TRIGGER ALL;\nTRUNCATE access.agent_identity_recovery,%s;\n' "$(cut -d'|' -f1 expected|paste -sd,)" >> restore
while IFS='|' read -r table columns types; do
 columns="\"${columns//,/\",\"}\""
 printf '%s\n' "\\copy (SELECT $columns FROM $table ORDER BY ROW($columns)::text COLLATE \"C\") TO '$table.in' WITH (FORMAT binary)" >> capture
 printf '%s\n' "\\copy $table ($columns) FROM '$table.in' WITH (FORMAT binary)" >> restore
 printf '%s\n' "\\copy (SELECT $columns FROM $table ORDER BY ROW($columns)::text COLLATE \"C\") TO '$table.out' WITH (FORMAT binary)" >> restore
done < expected
printf 'COMMIT;\n' >> capture
psqlq kernel -f capture >/dev/null
cat triggers >> restore
sequences="SELECT schemaname||'.'||sequencename FROM pg_sequences WHERE schemaname IN ('access','core','editorial','application_data') ORDER BY 1"
psqlq platform -c "$sequences" > names
psqlq kernel -c "$sequences" > source-names
cmp -s names source-names
while read -r seq; do
 [[ "$seq" =~ ^[a-z_]+\.[a-z0-9_]+$ ]]
 psqlq kernel -c "SELECT format('SELECT setval(%L, %s, %L);', '$seq', last_value, is_called) FROM $seq" >> restore
done < names
cat >> restore <<'END'
DO $$ BEGIN
 IF (SELECT count(*) FROM access.governance_bootstrap) <> 1 OR NOT EXISTS(SELECT 1 FROM core.partition_coverage WHERE ready)
 THEN RAISE EXCEPTION 'Invalid platform transfer'; END IF;
END; $$;
UPDATE platform_control.installation SET transferred_at=now() WHERE singleton;
END
# Compare a complete second copy before allowing COMMIT on this same psql connection.
echo "\\! bash -ec 'for f in *.in; do cmp -s \"\$f\" \"\${f%.in}.out\"; done; touch verified'" >> restore
printf '%s\n' "\\i verified" 'COMMIT;' >> restore
psqlq platform -f restore >/dev/null
echo 'Verified platform ownership, grants, receipts and identity rows'
