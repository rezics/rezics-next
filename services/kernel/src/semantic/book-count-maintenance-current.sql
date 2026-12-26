-- A manual adoption, even of the identical candidate, has a later revision than its proposal.
SELECT r.source
FROM semantic.candidate c
JOIN semantic.revision r ON r.route=c.route AND r.subject_id=c.subject_id AND r.revision=c.revision
JOIN semantic.acceptance_current d ON d.route=c.route AND d.subject_id=c.subject_id
  AND d.context_id=:context_id::uuid AND d.candidate_id=c.candidate_id AND d.slot_id=c.slot_id
JOIN editorial.write_basis b ON b.partition_no=c.route/16 AND b.transaction_id=r.recorded_transaction_id
WHERE c.route=:route::integer AND c.subject_id=:subject_id::uuid AND c.candidate_id=:candidate_id::uuid
  AND c.slot_id=:slot_id::uuid AND c.property='schema:wordCount' AND c.revision=:revision::integer
  AND d.verdict='accept' AND d.revision=c.revision AND d.head=1
  AND r.kind='propose' AND NOT r.source_unavailable AND NOT c.erasure_private
  AND b.principal_kind='account' AND b.principal_id=:actor::uuid AND b.client_id=:client_id::text
  AND b.requested_by IS NULL
LIMIT 1;
