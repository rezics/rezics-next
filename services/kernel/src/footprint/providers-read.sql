SELECT * FROM footprint.provider_total WHERE route=$1 AND account_id=$2 AND target_id=$3
  AND id>$4 ORDER BY id LIMIT $5;
