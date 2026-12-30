SELECT id, target_id, device_id, software_id, platform_id, progress_session_id,
       started_at, ended_at, reported_day::text AS reported_day, duration_seconds, recorded_at, measurement, revision
FROM footprint.entry
WHERE route=$1 AND account_id=$2 AND id=$3 AND deletion_id IS NULL;
