-- Generated from the current holder/checkpoint and Global head owners by generate.py.
WITH packet_inputs AS NOT MATERIALIZED (
  SELECT $1::integer[] AS homes, $3::integer[] AS holder_routes, $4::uuid[] AS holder_ids,
         $5::jsonb AS scalar_slots
), packet AS MATERIALIZED (
-- Derive checkpoints from all original homes, independently of holder existence.
SELECT 0 AS section, c.partition_no, c.epoch, c.position::text,
       NULL::integer AS route, NULL::text AS id, NULL::boolean AS has_present
FROM core.consumer_checkpoint c CROSS JOIN packet_inputs i
WHERE c.partition_no=ANY(i.homes) AND c.consumer=$2
UNION ALL
SELECT 1, NULL::integer, NULL::integer, NULL::text, h.route, h.id::text,
       COALESCE((SELECT true FROM semantic.outbound_link l
                 WHERE l.route=h.route AND l.subject_id=h.id AND l.present
                 LIMIT 1), false)
FROM packet_inputs i CROSS JOIN LATERAL unnest(i.holder_routes, i.holder_ids) AS h(route,id)
), required AS (
  SELECT r.route, r.id FROM packet_inputs i CROSS JOIN LATERAL unnest(i.holder_routes, i.holder_ids) AS r(route,id)
), gate AS MATERIALIZED (
  SELECT i.scalar_slots, cardinality(i.holder_routes) > 0
     AND cardinality(i.holder_routes) = cardinality(i.holder_ids)
     AND NOT EXISTS (
       SELECT 1 FROM required r
       LEFT JOIN packet p ON p.section=1 AND p.id=r.id::text
       GROUP BY r.route,r.id
       HAVING count(p.id)<>1 OR count(*) FILTER (WHERE p.route=r.route AND p.has_present IS FALSE)<>1
     ) AND NOT EXISTS (
       SELECT 1 FROM unnest(i.homes) needed(home)
       WHERE NOT EXISTS (SELECT 1 FROM packet p WHERE p.section=0 AND p.partition_no=needed.home)
     ) AS complete
  FROM packet_inputs i
), positive AS MATERIALIZED (
  SELECT EXISTS (SELECT FROM packet WHERE section=1 AND has_present)
  AND NOT EXISTS (
    SELECT FROM required r LEFT JOIN packet p ON p.section=1 AND p.id=r.id::text
    GROUP BY r.route,r.id HAVING count(p.id)<>1 OR count(*) FILTER (WHERE p.route=r.route AND p.has_present IS NOT NULL)<>1
  ) AND NOT EXISTS (
    SELECT FROM unnest(i.homes) t(home) WHERE NOT EXISTS (SELECT FROM packet p WHERE p.section=0 AND p.partition_no=t.home)
  ) AS usable
  FROM packet_inputs i
), located AS MATERIALIZED (
  SELECT to_jsonb(l)-'sort_target' AS v, l.id::uuid AS id, l.property, l.order_key, l.sort_target, l.candidate::uuid AS candidate FROM (
-- The native ordered Global relation range supplies only candidate locators.
-- The caller proves checkpoint coverage and rereads each locator's actual selected slot.
SELECT wanted.id::text AS id, wanted.property, link.slot_id::text AS slot,
       link.statement_id::text AS candidate, link.order_key, link.source_revision, link.source_security_revision::text, link.target_subject_id AS sort_target
FROM (
  SELECT r.* FROM jsonb_to_recordset($7::jsonb) r(route integer,id uuid,property text)
  JOIN packet p ON p.section=1 AND p.route=r.route AND p.id=r.id::text AND p.has_present
) wanted
CROSS JOIN LATERAL (
  SELECT slot_id, statement_id, order_key, target_subject_id, source_revision, source_security_revision
  FROM semantic.outbound_link
  WHERE route=wanted.route AND subject_id=wanted.id AND property=wanted.property
    AND context_id='00000000-0000-8000-8000-000000000000'::uuid
    AND filter_value='00000000-0000-0000-0000-000000000000'::uuid
    AND relation AND present
  ORDER BY order_key, target_subject_id, statement_id
  LIMIT $8::integer
) link
ORDER BY wanted.id, wanted.property, link.order_key, link.target_subject_id, link.statement_id
  ) l WHERE (SELECT usable FROM positive)
)
SELECT p.*, NULL::integer AS head_count, NULL::jsonb AS heads, NULL::jsonb AS locators FROM packet p
UNION ALL
SELECT 2, NULL::integer, NULL::integer, NULL::text, NULL::integer, NULL::text, NULL::boolean,
       folded.n, folded.heads, NULL::jsonb AS locators
FROM gate
CROSS JOIN LATERAL (
  WITH point AS MATERIALIZED (
  SELECT h.idx, sized.b, CASE WHEN sized.b <= 65536 THEN to_jsonb(h) END AS v FROM (
-- One indexed head per addressed slot. Only expanded slots have an editorial adoption.
SELECT wanted.idx, head.operation, to_jsonb(adopted) AS adoption
FROM jsonb_to_recordset(CASE WHEN gate.complete THEN gate.scalar_slots END) wanted(idx integer, route integer, subject_id uuid, slot_id uuid)
JOIN LATERAL (
  SELECT f.operation FROM semantic.fact f
  WHERE f.route = wanted.route AND f.subject_id = wanted.subject_id AND f.slot_id = wanted.slot_id
  ORDER BY f.log_seq DESC LIMIT 1
) head ON true
LEFT JOIN LATERAL (
  SELECT a.mode, a.head, a.selection, a.revision FROM semantic.adoption a
  WHERE head.operation = 'expand' AND a.route = wanted.route AND a.subject_id = wanted.subject_id
    AND a.slot_id = wanted.slot_id AND a.context_id = $6::uuid
  ORDER BY a.head DESC LIMIT 1
) adopted ON true
WHERE wanted.idx IS NOT NULL
  ) h CROSS JOIN LATERAL (SELECT octet_length(convert_to(to_jsonb(h)::text,'UTF8'))+2 AS b) sized
  )
  SELECT count(*)::integer AS n, CASE WHEN coalesce(sum(b),0)+2 <= 65536
    THEN (SELECT coalesce(jsonb_agg(v ORDER BY idx),'[]'::jsonb) FROM point) END AS heads
  FROM point
) folded
WHERE gate.complete AND gate.scalar_slots IS NOT NULL
UNION ALL
SELECT 3, NULL::integer, NULL::integer, NULL::text, NULL::integer, NULL::text, NULL::boolean,
       NULL::integer, NULL::jsonb,
       CASE WHEN (SELECT coalesce(sum(octet_length(convert_to(v::text,'UTF8'))+2),0)+2 FROM located) <= 65536
            THEN (SELECT coalesce(jsonb_agg(v ORDER BY id, property, order_key, sort_target, candidate),'[]'::jsonb) FROM located) END
FROM positive WHERE usable;
