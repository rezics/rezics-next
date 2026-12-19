-- migrate:up
-- The projection indexes disappear with receipt minimization. Only explicit
-- Global grants belong in this directory, never a private resource's sharing history.
CREATE FUNCTION core.staff_audit_target(command text, result jsonb) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT CASE
    WHEN command IN ('access.exposure.open', 'access.exposure.close') THEN result->>'group'
    WHEN command IN ('access.account.suspend', 'access.account.reinstate', 'access.account.set_rate_tier',
                     'access.agent-verification.approve', 'access.agent-verification.reject',
                     'access.agent-verification.revoked') THEN result->>'accountId'
    WHEN command IN ('access.grant.create', 'access.grant.change', 'access.grant.revoke',
                     'access.role-grant.create', 'access.role-grant.change', 'access.role-grant.revoke')
         AND result#>>'{resource,id}' = '00000000-0000-8000-8000-000000000000'
      THEN coalesce(result#>>'{subject,id}', result->>'subjectId', result#>>'{subject,kind}')
    WHEN command IN ('content.moderation:takedown', 'content.moderation.revision-restriction',
                     'content.manuscript.takedown', 'content.manuscript.restrict-revision') THEN result->>'targetId'
    WHEN command = 'content.media.takedown' THEN result->>'mediaId'
    WHEN command IN ('content.report.dismiss', 'content.report.triage') THEN result->>'reportId'
    WHEN command IN ('definitions.publish', 'definitions.activate', 'definition_catalogues.publish_artifact')
      THEN result->>'digest'
    WHEN command = 'definition_catalogues.activate' THEN result#>>'{pin,rootDigest}'
    WHEN command = 'subject.decide' AND result#>>'{acceptance,context}' = '00000000-0000-8000-8000-000000000000'
         AND result#>>'{acceptance,decision}' IN ('accept', 'reject') THEN result#>>'{acceptance,candidate}'
    WHEN command = 'content.resolve-appeal' THEN result->>'id'
  END
$$;

CREATE INDEX staff_audit_recent ON core.receipt (created_at DESC, transaction_id DESC, partition_no DESC)
  WHERE principal_kind = 'account' AND payload_state = 'present' AND core.staff_audit_target(command_kind, response) IS NOT NULL;
CREATE INDEX staff_audit_actor ON core.receipt (principal_id, created_at DESC, transaction_id DESC, partition_no DESC)
  WHERE principal_kind = 'account' AND payload_state = 'present' AND core.staff_audit_target(command_kind, response) IS NOT NULL;
CREATE INDEX staff_audit_action ON core.receipt (command_kind, created_at DESC, transaction_id DESC, partition_no DESC)
  WHERE principal_kind = 'account' AND payload_state = 'present' AND core.staff_audit_target(command_kind, response) IS NOT NULL;
CREATE INDEX staff_audit_target ON core.receipt
  (core.staff_audit_target(command_kind, response), created_at DESC, transaction_id DESC, partition_no DESC)
  WHERE principal_kind = 'account' AND payload_state = 'present' AND core.staff_audit_target(command_kind, response) IS NOT NULL;

-- migrate:down
DROP INDEX core.staff_audit_recent, core.staff_audit_actor, core.staff_audit_action, core.staff_audit_target;
DROP FUNCTION core.staff_audit_target(text, jsonb);
