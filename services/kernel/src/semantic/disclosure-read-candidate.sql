WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route,
         :subject_id::uuid AS subject_id,
         wanted.candidate_id
  FROM unnest(:candidate_ids::uuid[]) AS wanted(candidate_id)
)
SELECT i.candidate_id::text AS candidate_id, s.visibility,
       s.security_revision::text AS security_revision,
       (c.candidate_id IS NOT NULL OR f.statement_id IS NOT NULL) AS known,
       -- A proposal is unique. On the compact path two operations already
       -- require the ordinary locator and independent selected-source read.
       CASE WHEN c.candidate_id IS NOT NULL THEN c.property WHEN f.sole THEN f.property END AS property,
       CASE WHEN c.candidate_id IS NOT NULL THEN c.slot_id WHEN f.sole THEN f.slot_id END::text AS slot_id,
       CASE WHEN c.candidate_id IS NOT NULL THEN c.relation WHEN f.sole THEN f.relation END AS relation,
       (coalesce(c.erasure_private,false) OR EXISTS (
         SELECT 1 FROM semantic.retraction t WHERE t.route = i.route
           AND t.subject_id = i.subject_id AND t.candidate_id = i.candidate_id
       ) OR h.candidate_id IS NOT NULL OR d.candidate_id IS NOT NULL OR
         (b.principal_kind = 'account' AND
           (a.account_id IS NULL OR a.state <> 'active' OR a.authn_fenced)) OR l.state IN ('deleted','purging','purged')) AS hidden
FROM input i
JOIN semantic.subject s
  ON s.route = i.route AND s.subject_id = i.subject_id
LEFT JOIN semantic.candidate c
  ON c.route = i.route AND c.subject_id = s.subject_id AND c.candidate_id = i.candidate_id
LEFT JOIN LATERAL (
  -- Seek the newest operation for this identity. An assertion at the
  -- highest sequence is necessarily current in its own slot. A retraction
  -- only rules out its own slot, so keep the exact other-slot fallback.
  SELECT head.statement_id, head.slot_id, head.property, head.relation, head.sole
  FROM (
    SELECT recent.*, count(*) OVER () = 1 AS sole
    FROM (
      SELECT fact.statement_id, fact.slot_id, fact.operation, fact.log_seq,
             fact.property, fact.relation
      FROM semantic.fact fact
      WHERE fact.route = i.route AND fact.subject_id = i.subject_id AND fact.statement_id = i.candidate_id
        AND fact.kind = 'statement'
      ORDER BY fact.log_seq DESC LIMIT 2
    ) recent
    ORDER BY recent.log_seq DESC LIMIT 1
  ) head
  WHERE CASE WHEN head.operation = 'assert' THEN true ELSE (
    SELECT true
    FROM semantic.fact fact
    WHERE fact.route = i.route AND fact.subject_id = i.subject_id AND fact.statement_id = i.candidate_id
      AND fact.kind = 'statement' AND fact.operation = 'assert' AND fact.slot_id <> head.slot_id
      AND NOT EXISTS (
        SELECT 1 FROM semantic.fact newer
        WHERE newer.route = i.route AND newer.subject_id = i.subject_id
          AND newer.statement_id = i.candidate_id AND newer.slot_id = fact.slot_id
          AND newer.log_seq > fact.log_seq
      )
    ORDER BY fact.log_seq DESC LIMIT 1
  ) END
) f ON true
LEFT JOIN semantic.statement_disclosure d
  ON d.route = i.route AND d.subject_id = s.subject_id AND d.candidate_id = i.candidate_id AND (NOT d.disclosed OR EXISTS (SELECT 1 FROM semantic.retraction t
    WHERE t.route = i.route AND t.subject_id = d.subject_id AND t.candidate_id = d.candidate_id))
LEFT JOIN semantic.hidden_candidate h
  ON h.route = i.route AND h.subject_id = s.subject_id AND h.candidate_id = i.candidate_id
LEFT JOIN semantic.record_lifecycle l
  ON l.route = i.route AND l.subject_id = s.subject_id AND l.candidate_id = i.candidate_id
LEFT JOIN semantic.revision r
  ON r.route = c.route AND r.subject_id = c.subject_id AND r.revision = c.revision
LEFT JOIN editorial.write_basis b
  ON b.partition_no = (i.route >> 4) AND b.transaction_id = r.recorded_transaction_id
LEFT JOIN access.account a
  ON b.principal_kind = 'account'
 AND a.route = get_byte(uuid_send(b.principal_id), 10) * 256 + get_byte(uuid_send(b.principal_id), 11)
 AND a.account_id = b.principal_id;
