-- Exactly one arm is live. Keep the selection bounds inside each arm so a
-- generic plan never searches a category for the next member of one account.
WITH bounds AS NOT MATERIALIZED (
  SELECT :resource::nullable(uuid) AS resource_id,:route::nullable(integer) AS route,
         :category::text AS category,:account::nullable(uuid) AS owner_id,:undo::nullable(uuid) AS batch_id,
         :after::text::bigint AS lower_id,:through::text::bigint AS upper_id
), candidates AS MATERIALIZED (
  SELECT r AS resource FROM content.file_resource r CROSS JOIN bounds b
   WHERE b.resource_id IS NOT NULL AND r.route=b.route
     AND r.category=b.category AND r.resource_id=b.resource_id
     AND r.owner_kind='account' AND r.owner_id=b.owner_id
     AND (b.batch_id IS NULL OR r.undo_batch=b.batch_id)
  UNION ALL
  (SELECT r FROM content.file_resource r CROSS JOIN bounds b
   WHERE b.resource_id IS NULL AND b.owner_id IS NULL AND b.batch_id IS NULL
     AND r.owner_kind='account' AND r.category=b.category
     AND r.serial_id>b.lower_id AND r.serial_id<=b.upper_id
   ORDER BY r.serial_id LIMIT 25)
  UNION ALL
  (SELECT r FROM content.file_resource r CROSS JOIN bounds b
   WHERE b.resource_id IS NULL AND b.owner_id IS NOT NULL AND b.batch_id IS NULL
     AND r.owner_kind='account' AND r.category=b.category AND r.owner_id=b.owner_id
     AND r.serial_id>b.lower_id AND r.serial_id<=b.upper_id
   ORDER BY r.serial_id LIMIT 25)
  UNION ALL
  (SELECT r FROM content.file_resource r CROSS JOIN bounds b
   WHERE b.resource_id IS NULL AND b.owner_id IS NULL AND b.batch_id IS NOT NULL
     AND r.owner_kind='account' AND r.category=b.category AND r.undo_batch=b.batch_id
     AND r.serial_id>b.lower_id AND r.serial_id<=b.upper_id
   ORDER BY r.serial_id LIMIT 25)
  UNION ALL
  (SELECT r FROM content.file_resource r CROSS JOIN bounds b
   WHERE b.resource_id IS NULL AND b.owner_id IS NOT NULL AND b.batch_id IS NOT NULL
     AND r.owner_kind='account' AND r.category=b.category AND r.owner_id=b.owner_id AND r.undo_batch=b.batch_id
     AND r.serial_id>b.lower_id AND r.serial_id<=b.upper_id
   ORDER BY r.serial_id LIMIT 25)
), choices AS MATERIALIZED (
  SELECT resource,content.file_effective_rule((resource).category,(resource).owner_id,(resource).resource_id) AS effective
    FROM candidates
), targets AS (
  SELECT resource,effective,CASE WHEN b.batch_id IS NULL THEN effective ELSE (resource).undo_revision END AS target
    FROM choices CROSS JOIN bounds b
)
SELECT (resource).serial_id::text AS serial_id,(resource).pricing_epoch::text AS epoch,
       (resource).route,(resource).resource_id,(resource).owner_id,
       (resource).visible AND (resource).files>0 AS live,
       (resource).reserved_bytes>0 OR (resource).reserved_files>0 AS pending,
       (resource).rule_revision::text AS revision,effective::text AS effective,
       (resource).undo_batch,(resource).charged_bytes::text AS charged,
       (resource).distribution_bytes::text AS distribution,(resource).archive_bytes::text AS archive,
       target::text AS target,q.charged::text AS proposed_charged,
       q.distribution::text AS proposed_distribution,q.archive::text AS proposed_archive
FROM targets CROSS JOIN LATERAL content.file_quote(resource,target) q
ORDER BY (resource).serial_id;
