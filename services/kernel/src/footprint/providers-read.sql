SELECT id, target_id, provider, source_account, external_title, "window", observed_at, duration_seconds FROM footprint.provider_total WHERE route=$1 AND account_id=$2 AND target_id=$3 AND deletion_id IS NULL
  AND id>$4 ORDER BY id LIMIT $5;
