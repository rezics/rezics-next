-- An exact revision or the last 64 revisions of one subject, using the revision primary key.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :subject_id::uuid AS subject_id, :context_id::uuid AS context_id,
    :partition_no::integer AS partition_no, :revision::integer AS revision,
    NULLIF(:independent_for::text, '')::uuid AS independent_for
), revisions AS MATERIALIZED (
  SELECT r.revision, r.recorded_transaction_id
  FROM input
  CROSS JOIN LATERAL (
    SELECT source.revision, source.kind, source.recorded_transaction_id
    FROM semantic.revision source
    WHERE source.route = input.route AND source.subject_id = input.subject_id
      AND source.revision BETWEEN greatest(input.revision, 1) AND coalesce(nullif(input.revision, 0), 2147483647)
    ORDER BY source.revision DESC LIMIT 64
  ) r
  WHERE r.kind = 'adopt'
), adopted AS MATERIALIZED (
  SELECT a.route, a.subject_id, a.revision, a.slot_id, a.context_id, a.head, a.selection, r.recorded_transaction_id
  FROM revisions r
  CROSS JOIN input
  JOIN semantic.subject s ON s.route = input.route AND s.subject_id = input.subject_id
  CROSS JOIN LATERAL (
    SELECT scoped.*, count(*) OVER () AS matches
    FROM (
      SELECT a.route, a.subject_id, a.revision, a.slot_id, a.context_id, a.head, a.selection
      FROM semantic.adoption a
      WHERE a.route = input.route AND a.subject_id = input.subject_id AND a.revision = r.revision
        AND a.context_id = input.context_id AND a.mode = 'replace'
      LIMIT 2
    ) scoped
  ) a
  WHERE a.matches = 1 AND s.visibility = 'visible'
    AND (
      SELECT redirect.target FROM semantic.redirect redirect
      WHERE redirect.route = a.route AND redirect.subject_id = a.subject_id
      ORDER BY redirect.sequence DESC LIMIT 1
    ) IS NULL
)
SELECT c.candidate_id::text AS "sourceId", author.principal_id::text AS "accountId", a.revision,
  to_char(adopter.recorded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "adoptedAt"
FROM adopted a
CROSS JOIN input
JOIN LATERAL (
  SELECT current_slot.mode, current_slot.selection
  FROM semantic.adoption current_slot
  WHERE (current_slot.route, current_slot.subject_id, current_slot.slot_id, current_slot.context_id)
    = (a.route, a.subject_id, a.slot_id, a.context_id)
  ORDER BY current_slot.head DESC LIMIT 1
) latest ON latest.mode = 'replace'
LEFT JOIN semantic.adoption prior
  ON prior.route = a.route AND prior.subject_id = a.subject_id AND prior.slot_id = a.slot_id
  AND prior.context_id = a.context_id AND prior.head = a.head - 1
  AND (input.independent_for IS NOT NULL OR prior.mode = 'replace')
CROSS JOIN LATERAL (
  SELECT item.candidate FROM jsonb_to_recordset(a.selection) AS item(candidate uuid) LIMIT 32
) chosen
JOIN semantic.candidate c
  ON c.route = a.route AND c.subject_id = a.subject_id AND c.slot_id = a.slot_id AND c.candidate_id = chosen.candidate
JOIN semantic.revision proposal
  ON proposal.route = c.route AND proposal.subject_id = c.subject_id AND proposal.revision = c.revision
  AND proposal.kind = 'propose' AND proposal.revision < a.revision
JOIN editorial.write_basis author
  ON author.partition_no = input.partition_no AND author.transaction_id = proposal.recorded_transaction_id
  AND author.principal_kind = 'account'
-- Ordinary authored revisions enroll the original proposer as operator.
JOIN semantic.erasure_source_role ordinary
  ON ordinary.partition_no = author.partition_no AND ordinary.transaction_id = author.transaction_id
  AND ordinary.account_id = author.principal_id AND ordinary.role = 'operator'
JOIN access.account account
  ON account.route = get_byte(uuid_send(author.principal_id), 10) * 256 + get_byte(uuid_send(author.principal_id), 11)
  AND account.account_id = author.principal_id AND account.state = 'active' AND NOT account.authn_fenced
LEFT JOIN LATERAL (
  SELECT reviewer.recorded_at
  FROM editorial.write_basis reviewer
  JOIN access.account reviewer_account
    ON reviewer_account.route = get_byte(uuid_send(reviewer.principal_id), 10) * 256 + get_byte(uuid_send(reviewer.principal_id), 11)
    AND reviewer_account.account_id = reviewer.principal_id AND reviewer_account.kind = 'actor'
  WHERE reviewer.partition_no = input.partition_no AND reviewer.transaction_id = a.recorded_transaction_id
    AND reviewer.principal_kind = 'account' AND reviewer.principal_id <> author.principal_id
    AND reviewer.requested_by IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM semantic.erasure_locator delegated
      WHERE delegated.partition_no = reviewer.partition_no AND delegated.source_transaction_id = reviewer.transaction_id
        AND delegated.store = 'write_basis' AND delegated.role = 'acting-human'
    )
) adopter ON input.independent_for IS NOT NULL
WHERE (input.independent_for IS NULL OR (
    author.principal_id = input.independent_for AND author.requested_by IS NULL AND account.kind = 'actor'
    AND adopter.recorded_at IS NOT NULL
    AND c.statement @? 'strict $.references[*].parts[*] ? (@.value.type == "value" && exists(@.value.content) && @.value.content != null)'::jsonpath
    AND NOT EXISTS (
      SELECT 1 FROM semantic.erasure_locator delegated
      WHERE delegated.partition_no = author.partition_no AND delegated.source_transaction_id = author.transaction_id
        AND delegated.store = 'write_basis' AND delegated.role = 'acting-human'
    )
    AND EXISTS (
      SELECT 1 FROM semantic.context context
      WHERE context.route = get_byte(uuid_send(a.context_id), 10) * 256 + get_byte(uuid_send(a.context_id), 11)
        AND context.context_id = a.context_id AND context.state = 'active'
    )
  ))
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
ORDER BY a.revision DESC, c.candidate_id
LIMIT 32;
