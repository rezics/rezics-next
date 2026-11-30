INSERT INTO footprint.entry
  (route,account_id,id,target_id,device_id,software_id,platform_id,
   progress_session_id,started_at,ended_at,reported_day,duration_seconds,measurement,origin_id,recorded_at)
VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
ON CONFLICT (route,account_id,origin_id) DO NOTHING RETURNING id,revision;
