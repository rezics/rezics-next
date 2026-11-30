-- Derive checkpoints from all original homes, independently of holder existence.
SELECT 0 AS section, c.partition_no, c.epoch, c.position::text,
       NULL::integer AS route, NULL::text AS id, NULL::boolean AS has_present
FROM core.consumer_checkpoint c
WHERE c.partition_no=ANY($1::integer[]) AND c.consumer=$2
UNION ALL
SELECT 1, NULL::integer, NULL::integer, NULL::text, h.route, h.id::text,
       COALESCE((SELECT true FROM semantic.outbound_link l
                 WHERE l.route=h.route AND l.subject_id=h.id AND l.present
                 LIMIT 1), false)
FROM unnest($3::integer[], $4::uuid[]) AS h(route,id);
