UPDATE footprint.entry SET target_id=$4, device_id=$5, software_id=$6, platform_id=$7, progress_session_id=$8,
  started_at=$9, ended_at=$10, reported_day=$11, duration_seconds=$12, revision=revision+1
WHERE route=$1 AND account_id=$2 AND id=$3 AND deletion_id IS NULL AND revision=$13 AND revision<2147483647
RETURNING id,revision;
