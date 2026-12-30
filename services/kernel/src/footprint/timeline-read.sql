SELECT entry.id, entry.target_id, entry.device_id, entry.software_id, entry.platform_id, entry.progress_session_id,
       entry.started_at, entry.ended_at, entry.reported_day::text AS reported_day, entry.duration_seconds,
       entry.recorded_at, entry.measurement, entry.revision, page.sort_at::text AS sort_at
  FROM (
    SELECT route, account_id, sort_at, id FROM footprint.timeline
    WHERE route=$1 AND account_id=$2 AND scope=$3
      AND sort_at >= $4::timestamptz AND sort_at < $5::timestamptz
      AND (sort_at,id) < ($6::timestamptz,$7::uuid)
    ORDER BY sort_at DESC,id DESC LIMIT $8
  ) page
  JOIN footprint.entry entry USING (route, account_id, id)
  WHERE entry.deletion_id IS NULL
  ORDER BY page.sort_at DESC,page.id DESC;
