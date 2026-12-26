-- A create that merely resolves an existing claim never replaces its recording principal.
SELECT r.source->>'record_revision' AS initial_revision, r.source->>'digest' AS initial_digest
FROM semantic.external_claim c
JOIN semantic.revision r ON r.route=c.route AND r.subject_id=c.subject_id AND r.revision=1
  AND r.recorded_transaction_id=c.recorded_transaction_id AND r.kind='create'
JOIN editorial.write_basis b ON b.partition_no=c.route/16 AND b.transaction_id=c.recorded_transaction_id
JOIN access.account a ON a.route=:actor_route::integer AND a.account_id=b.principal_id
JOIN access.operator_relation_slot link ON link.route=a.route AND link.subject_account_id=a.account_id
  AND link.reservation_id=a.operator_reservation_id AND link.operator_account_id=a.operator_account_id
JOIN access.account operator_account
  ON operator_account.route=get_byte(uuid_send(a.operator_account_id),10)*256+get_byte(uuid_send(a.operator_account_id),11)
  AND operator_account.account_id=a.operator_account_id
WHERE c.route=:route::integer AND c.subject_id=:subject_id::uuid
  AND c.source=:source::text AND c.external_id=:external_id::text
  AND NOT r.source_unavailable AND r.source->>'source'=c.source AND r.source->>'external_id'=c.external_id
  AND r.source->>'converter_revision'=:converter::text AND r.source->>'field_group'='facts'
  AND b.principal_kind='account' AND b.principal_id=:actor::uuid AND b.client_id=:client_id::text
  AND b.requested_by IS NULL AND a.kind='actor' AND a.state='active' AND NOT a.authn_fenced
  -- Existing claims do not snapshot the operator. Only the original link proves continuity.
  AND a.operator_relation_version=1 AND NOT link.terminal
  AND operator_account.state='active' AND NOT operator_account.authn_fenced
  AND operator_account.operator_account_id IS NULL
  AND NOT EXISTS (SELECT 1 FROM semantic.erasure_provenance p
    WHERE p.partition_no=b.partition_no AND p.transaction_id=b.transaction_id AND p.minimized)
LIMIT 1
FOR SHARE OF c;
