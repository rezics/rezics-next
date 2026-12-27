-- The editor observes the selection without a caller. Only a matching writer can continue it.
SELECT r.source, b.principal_id=:actor::nullable(uuid) AND b.client_id=:client_id::nullable(text) AS caller_matches
FROM semantic.candidate c
JOIN semantic.revision r ON r.route=c.route AND r.subject_id=c.subject_id AND r.revision=c.revision
JOIN semantic.acceptance_current d ON d.route=c.route AND d.subject_id=c.subject_id
  AND d.context_id=:context_id::uuid AND d.candidate_id=c.candidate_id AND d.slot_id=c.slot_id
JOIN editorial.write_basis b ON b.partition_no=c.route/16 AND b.transaction_id=r.recorded_transaction_id
JOIN semantic.external_claim claim ON claim.route=c.route AND claim.subject_id=c.subject_id
  AND claim.source=r.source->>'source' AND claim.external_id=r.source->>'external_id'
JOIN editorial.write_basis origin ON origin.partition_no=b.partition_no AND origin.transaction_id=claim.recorded_transaction_id
  AND origin.principal_kind='account' AND origin.principal_id=b.principal_id AND origin.client_id=b.client_id
  AND origin.requested_by IS NULL
-- Stop and human reselection can retain both the candidate and its citation.
JOIN LATERAL (
  SELECT a.revision, a.mode, a.selection FROM semantic.adoption a
  WHERE a.route=c.route AND a.subject_id=c.subject_id AND a.context_id=d.context_id AND a.slot_id=c.slot_id
  ORDER BY a.head DESC LIMIT 1
) selected ON selected.revision=c.revision AND selected.mode='replace'
  AND jsonb_array_length(selected.selection)=1 AND selected.selection->0->>'candidate'=c.candidate_id::text
WHERE c.route=:route::integer AND c.subject_id=:subject_id::uuid AND c.candidate_id=:candidate_id::uuid
  AND c.slot_id=:slot_id::uuid AND c.property='schema:wordCount' AND c.revision=:revision::integer
  AND d.verdict='accept' AND d.revision=c.revision AND d.head=1
  AND NOT EXISTS (SELECT 1 FROM semantic.acceptance_current later
    WHERE later.route=c.route AND later.subject_id=c.subject_id AND later.context_id=d.context_id
      AND later.slot_id=c.slot_id AND later.revision>c.revision)
  AND r.kind='propose' AND NOT r.source_unavailable AND NOT c.erasure_private
  AND r.source->>'field_group'='facts' AND b.principal_kind='account' AND b.requested_by IS NULL
LIMIT 1;
