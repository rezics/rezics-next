WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :account_id::uuid AS account_id,
         :participants::text[] AS participants, :at::timestamptz AS at
), enrollment AS MATERIALIZED (
  SELECT singleton FROM access.main_erasure_receiving WHERE partition_no=0 FOR SHARE
), delivered AS MATERIALIZED (
  SELECT d.version, d.at
  FROM access.main_erasure_evidence d CROSS JOIN input i
  WHERE d.route=i.route AND d.account_id=i.account_id AND NOT d.late_items
    AND jsonb_exists_all(d.outcomes, ARRAY['library','commerce','content','community',
          'semantic','search','imports','delivery','shared-history'])
  FOR SHARE OF d
)
UPDATE access.erasure e
SET completed_at = i.at
FROM input i
WHERE e.route = i.route AND e.account_id = i.account_id AND e.completed_at IS NULL
  AND e.workflow_until IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM access.erasure_late_item l
                  WHERE l.route = i.route AND l.account_id = i.account_id AND l.resolved_at IS NULL)
  AND CASE WHEN EXISTS (SELECT FROM enrollment WHERE singleton)
      THEN e.version=1 AND EXISTS (SELECT FROM delivered d WHERE d.version=e.version AND d.at=e.at)
       AND (SELECT count(*) FROM access.erasure_acknowledgement
            WHERE route=i.route AND account_id=i.account_id
              AND participant IN ('access','auth','shared-history'))=3
      ELSE (SELECT count(*) FROM access.erasure_acknowledgement
            WHERE route=i.route AND account_id=i.account_id
              AND participant=ANY(i.participants))=cardinality(i.participants)
      END
RETURNING completed_at::text;
