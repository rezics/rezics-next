#!/bin/sh
# Produce a private PostgreSQL archive. Keep the live erasure journal under separate custody.
set -eu
umask 077

if [ "$#" -ne 2 ] || [ ! -d "$2" ]; then
    echo 'Usage: backup.sh compose|postgres EXISTING_PRIVATE_DIRECTORY' >&2
    exit 2
fi
mode=$1
case "$mode" in
    compose)
        : "${VAULT_ENV:?Set VAULT_ENV to the Compose environment file}"
        compose_file="$(dirname "$0")/../compose.yaml"
        ;;
    postgres)
        # Use libpq settings, including PGSERVICE or PGPASSFILE. Never put a password on argv.
        : "${PGDATABASE:?Set PGDATABASE to the Vault database name}"
        ;;
    *)
        echo 'Choose compose or postgres.' >&2
        exit 2
        ;;
esac

postgres_tool() {
    if [ "$mode" = compose ]; then
        docker compose --env-file "$VAULT_ENV" -f "$compose_file" exec -T database "$@"
    else
        "$@"
    fi
}

root=$(cd "$2" && pwd -P)
snapshot=$(mktemp -d "$root/vault-$(date -u +%Y%m%dT%H%M%SZ)-XXXXXXXX")
# A scheduler can copy a directory only after the checksum file appears. Never replace an older copy.
set -- pg_dump --no-password --format=custom --no-owner --no-acl \
    --exclude-table-data=public.vault_sessions --exclude-table-data=public.vault_pairing \
    --exclude-table-data=public.vault_recovery_requests --exclude-table-data=public.vault_emergency_alerts
if [ "$mode" = compose ]; then
    set -- "$@" -U vault -d vault
fi
postgres_tool "$@" >"$snapshot/vault.dump"
postgres_tool pg_restore --list <"$snapshot/vault.dump" >"$snapshot/contents"
for relation in vault_profiles vault_managed_keys vault_managed_releases vault_devices vaults vault_grants vault_commits vault_revisions vault_objects vault_chunks vault_boxes vault_erasures vault_journal vault_audit vault_trust vault_emergency vault_emergency_audit vault_takeovers; do
    if ! grep -Fq " TABLE DATA public $relation " "$snapshot/contents"; then
        echo 'Missing a required Vault table in the archive.' >&2
        exit 1
    fi
done
if grep -Eq ' TABLE DATA public vault_(sessions|pairing|recovery_requests|emergency_alerts) ' "$snapshot/contents"; then
    echo 'Unexpected session data in the archive.' >&2
    exit 1
fi
# Decode the payload without opening a connection to a target database.
postgres_tool pg_restore --no-owner --no-acl --file=/dev/null <"$snapshot/vault.dump"
(
    cd "$snapshot"
    sha256sum vault.dump contents >.checksums
    mv .checksums SHA256SUMS
)
printf '%s\n' "$snapshot"
