#!/bin/sh
# Stream the tracked sources for one Vault release, including everything the
# workspace resolver and Docker build need. Keep generated apps and local data out.
set -eu
cd "$(dirname "$0")/../../.."
commit=$(git rev-parse --verify --end-of-options "${1:-HEAD}^{commit}")
exec git archive --format=tar --prefix=vault/ "$commit" -- \
  .gitignore LICENSE package.json bun.lock 'patches/*.patch' \
  'apps/*/package.json' 'packages/*/package.json' 'services/*/package.json' \
  apps/vault packages/ui packages/vault packages/updater packages/browser-contract services/vault \
  packages/brand-tools scripts/brand-icons.mjs \
  docs/vault.md docs/goals/vault.md docs/goals/vault.capabilities.md
