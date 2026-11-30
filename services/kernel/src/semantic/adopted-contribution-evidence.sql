-- Resolve a single Global editorial adoption revision, never the subject's revision history.
WITH adopted AS MATERIALIZED (
  SELECT a.route, a.subject_id, a.revision, a.slot_id, a.context_id, a.head, a.selection
  FROM semantic.adoption a
  JOIN semantic.revision r USING (route, subject_id, revision)
  JOIN semantic.subject s USING (route, subject_id)
  WHERE a.route = :route::integer AND a.subject_id = :subject_id::uuid AND a.revision = :revision::integer
    AND a.context_id = :context_id::uuid AND a.mode = 'replace' AND r.kind = 'adopt'
    AND s.visibility = 'visible'
    AND (
      SELECT redirect.target FROM semantic.redirect redirect
      WHERE redirect.route = a.route AND redirect.subject_id = a.subject_id
      ORDER BY redirect.sequence DESC LIMIT 1
    ) IS NULL
  LIMIT 2
)
SELECT c.candidate_id::text AS "sourceId", author.principal_id::text AS "accountId"
FROM adopted a
JOIN LATERAL (
  SELECT current_slot.mode, current_slot.selection
  FROM semantic.adoption current_slot
  WHERE (current_slot.route, current_slot.subject_id, current_slot.slot_id, current_slot.context_id)
    = (a.route, a.subject_id, a.slot_id, a.context_id)
  ORDER BY current_slot.head DESC LIMIT 1
) latest ON latest.mode = 'replace'
LEFT JOIN semantic.adoption prior
  ON prior.route = a.route AND prior.subject_id = a.subject_id AND prior.slot_id = a.slot_id
  AND prior.context_id = a.context_id AND prior.head = a.head - 1 AND prior.mode = 'replace'
CROSS JOIN LATERAL jsonb_to_recordset(a.selection) AS chosen(candidate uuid)
JOIN semantic.candidate c
  ON c.route = a.route AND c.subject_id = a.subject_id AND c.slot_id = a.slot_id AND c.candidate_id = chosen.candidate
JOIN semantic.revision proposal
  ON proposal.route = c.route AND proposal.subject_id = c.subject_id AND proposal.revision = c.revision
  AND proposal.kind = 'propose' AND proposal.revision < a.revision
JOIN editorial.write_basis author
  ON author.partition_no = :partition_no::integer AND author.transaction_id = proposal.recorded_transaction_id
  AND author.principal_kind = 'account'
-- Ordinary authored revisions enroll the original proposer as operator.
JOIN semantic.erasure_source_role ordinary
  ON ordinary.partition_no = author.partition_no AND ordinary.transaction_id = author.transaction_id
  AND ordinary.account_id = author.principal_id AND ordinary.role = 'operator'
JOIN access.account account
  ON account.route = get_byte(uuid_send(author.principal_id), 10) * 256 + get_byte(uuid_send(author.principal_id), 11)
  AND account.account_id = author.principal_id AND account.state = 'active' AND NOT account.authn_fenced
WHERE (SELECT count(*) FROM adopted) = 1
  AND (a.head = 1 OR prior.head IS NOT NULL)
  AND latest.selection @> jsonb_build_array(jsonb_build_object('candidate', c.candidate_id::text))
  AND NOT COALESCE(prior.selection @> jsonb_build_array(jsonb_build_object('candidate', c.candidate_id::text)), false)
  AND c.origin = 'proposal' AND NOT c.erasure_private
  AND NOT EXISTS (
    SELECT 1 FROM semantic.source_candidate imported
    WHERE imported.route = c.route AND imported.subject_id = c.subject_id AND imported.candidate_id = c.candidate_id
  )
  AND NOT EXISTS (
    SELECT 1 FROM semantic.erasure_provenance p
    WHERE p.partition_no = author.partition_no AND p.transaction_id = author.transaction_id AND p.minimized
  )
  AND NOT EXISTS (
    SELECT 1 FROM semantic.hidden_candidate h
    WHERE h.route = c.route AND h.subject_id = c.subject_id AND h.candidate_id = c.candidate_id
  )
  AND NOT EXISTS (
    SELECT 1 FROM semantic.statement_disclosure d
    WHERE d.route = c.route AND d.subject_id = c.subject_id AND d.candidate_id = c.candidate_id AND NOT d.disclosed
  )
  AND NOT EXISTS (
    SELECT 1 FROM semantic.record_lifecycle l
    WHERE l.route = c.route AND l.subject_id = c.subject_id AND l.candidate_id = c.candidate_id AND l.state <> 'active'
  )
  AND NOT EXISTS (
    SELECT 1 FROM semantic.retraction t
    WHERE t.route = c.route AND t.subject_id = c.subject_id AND t.candidate_id = c.candidate_id
  )
ORDER BY c.candidate_id;
