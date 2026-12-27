-- Rotate the first slot across independent tabs. The two unique keys arbitrate
-- concurrent admissions and first requests whose response was lost.
INSERT INTO search.collection_visit
  (partition_no, episode, binding, slot, lease, lease_until, expires_at)
SELECT 0, :episode::uuid, :binding::bytea, free.slot, :lease::uuid, :until::timestamptz,
       clock_timestamp() + interval '5 minutes'
FROM (
  SELECT (i + :start::integer) % 256 AS slot
  FROM generate_series(0,255) AS g(i)
  WHERE NOT EXISTS (
    SELECT 1 FROM search.collection_visit v
    WHERE v.partition_no=0 AND v.slot=(i + :start) % 256
  )
  LIMIT 1
) free
WHERE :until > clock_timestamp()
ON CONFLICT DO NOTHING;
