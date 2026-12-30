SELECT target_id, device_id, software_id, platform_id, progress_session_id,
       coalesce(started_at::text, reported_day::text, recorded_at::text) AS title,
       duration_seconds::text AS seconds
FROM footprint.entry
WHERE :entry::boolean AND route=:route::integer AND account_id=:account::uuid
  AND id=:id::uuid AND deletion_id=:deletion::uuid
UNION ALL
SELECT target_id, NULL, NULL, NULL, NULL, provider || ' · ' || external_title, duration_seconds::text
FROM footprint.provider_total
WHERE NOT :entry::boolean AND route=:route::integer AND account_id=:account::uuid
  AND id=:id::uuid AND deletion_id=:deletion::uuid
LIMIT 1;
