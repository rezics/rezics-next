#!/bin/sh
set -eu

while read -r local_ref local_tip remote_ref remote_tip; do
  [ "$remote_ref" = refs/heads/dev ] || continue
  dev_tip=$(git --no-replace-objects rev-parse --verify refs/heads/dev 2>/dev/null) || dev_tip=
  if [ -z "$dev_tip" ] || [ "$local_tip" != "$dev_tip" ]; then
    echo 'Integrate the reviewed changes into local dev before pushing dev.' >&2
    exit 1
  fi
done
