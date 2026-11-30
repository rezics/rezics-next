SELECT measurement, SUM(entry_count)::text AS entries, SUM(measured_count)::text AS "measuredEntries",
  SUM(duration_seconds)::text AS seconds
FROM footprint.total WHERE route=$1 AND account_id=$2 AND scope=$3
  AND bucket_day >= $4::date AND bucket_day <= $5::date - 1
GROUP BY measurement ORDER BY measurement;
