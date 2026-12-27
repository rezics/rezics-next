-- Global links have no overriding layer. Seek each declared relation independently
-- so a large property cannot consume another property's preview or sentinel.
SELECT wanted.property, payload.slot_id::text AS slot, page.statement_id::text AS statement,
       NULLIF(page.target_subject_id, '00000000-0000-0000-0000-000000000000'::uuid)::text AS target,
       payload.external, payload.value, page.order_key, native.fact AS native_fact
FROM unnest(:properties::text[]) AS wanted(property)
CROSS JOIN LATERAL (
  SELECT links.route, links.subject_id, links.statement_id, links.target_subject_id, links.order_key
  FROM semantic.outbound_link AS links
  WHERE links.route = :route::integer AND links.subject_id = :subject_id::uuid
    AND links.present AND links.relation
    AND links.context_id = '00000000-0000-8000-8000-000000000000'::uuid
    AND links.property = wanted.property AND links.filter_value = '00000000-0000-0000-0000-000000000000'::uuid
    AND (links.order_key, links.target_subject_id, links.statement_id) >
        ('' COLLATE "C", '00000000-0000-0000-0000-000000000000'::uuid, '00000000-0000-0000-0000-000000000000'::uuid)
  ORDER BY links.order_key, links.target_subject_id, links.statement_id
  LIMIT :page_limit::integer
) AS page
-- Hydrate one membership per admitted key, then verify the live tuple from this snapshot.
JOIN LATERAL (
  SELECT member.slot_id, member.external, member.value, member.present, member.relation,
         member.order_key, member.target_subject_id
  FROM semantic.outbound_link member
  WHERE member.route = page.route AND member.subject_id = page.subject_id
    AND member.context_id = '00000000-0000-8000-8000-000000000000'::uuid
    AND member.property = wanted.property AND member.filter_value = '00000000-0000-0000-0000-000000000000'::uuid
    AND member.statement_id = page.statement_id
  LIMIT 1
) AS payload ON payload.present AND payload.relation
  AND (payload.order_key, payload.target_subject_id) = (page.order_key, page.target_subject_id)
-- Only an exact compact assertion with one native recording revision and no
-- proposal can supply its own provenance. The public reader composes its
-- candidate disclosure check against the same snapshot.
LEFT JOIN LATERAL (
  SELECT jsonb_build_object('kind', f.kind, 'language', f.language, 'property', f.property,
    'statement_id', f.statement_id, 'operation', f.operation, 'body', f.body,
    'fact_release', revision.release, 'fact_revision', revision.revision) AS fact
  FROM LATERAL (
    SELECT h.operation FROM semantic.fact h
    WHERE (h.route,h.subject_id,h.slot_id)=(page.route,page.subject_id,payload.slot_id)
    ORDER BY h.log_seq DESC LIMIT 1
  ) head
  CROSS JOIN LATERAL (
    SELECT s.kind,s.language,s.property,s.statement_id,s.operation,s.body,s.recorded_transaction_id,s.relation
    FROM semantic.fact s
    WHERE (s.route,s.subject_id,s.slot_id,s.statement_id)=
          (page.route,page.subject_id,payload.slot_id,page.statement_id)
      AND s.statement_id IS NOT NULL AND s.kind='statement'
    ORDER BY s.log_seq DESC LIMIT 1
  ) f
  CROSS JOIN LATERAL (
    SELECT min(r.revision) AS revision,min(r.release) AS release
    FROM (
      SELECT revision,release,source FROM semantic.revision
      WHERE (route,subject_id,recorded_transaction_id)=(page.route,page.subject_id,f.recorded_transaction_id)
      LIMIT 2
    ) r
    HAVING count(*)=1 AND bool_and(r.source IS NULL OR r.source='null'::jsonb)
  ) revision
  WHERE :prove_native::boolean AND head.operation<>'expand' AND f.operation='assert'
    AND f.property=wanted.property AND f.relation AND octet_length(f.body::text)<=8192
    AND EXISTS (SELECT FROM semantic.subject s
      WHERE (s.route,s.subject_id)=(page.route,page.subject_id) AND s.visibility='visible')
    AND NOT EXISTS (SELECT FROM semantic.candidate c
      WHERE (c.route,c.subject_id,c.candidate_id)=(page.route,page.subject_id,page.statement_id))
) native ON true
ORDER BY wanted.property, page.order_key, page.target_subject_id, page.statement_id;
