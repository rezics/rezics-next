INSERT INTO footprint.provider_total AS current
  (route,account_id,id,target_id,provider,source_account,external_title,"window",observed_at,duration_seconds)
VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
ON CONFLICT (route,account_id,provider,source_account,external_title,"window") WHERE deletion_id IS NULL DO UPDATE
SET target_id=excluded.target_id, observed_at=excluded.observed_at, duration_seconds=excluded.duration_seconds
WHERE excluded.observed_at > current.observed_at
RETURNING id;
