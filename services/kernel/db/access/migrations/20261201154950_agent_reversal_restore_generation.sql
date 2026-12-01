-- migrate:up
CREATE OR REPLACE FUNCTION access.validate_identity_reversal_settlement() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 component jsonb;
 receiving jsonb;
 technical access.agent_identity_technical_source%ROWTYPE;
 idx integer;
BEGIN
 IF NEW.transaction_id::text IS DISTINCT FROM current_setting('access.identity_reversal_transaction',true)
  OR NOT EXISTS(SELECT 1 FROM core.receipt c JOIN core.outbox o
    ON (o.partition_no,o.epoch,o.position)=(c.partition_no,c.epoch,c.position)
   JOIN core.partition p ON p.partition_no=c.partition_no
   CROSS JOIN core.history_family_domain d
   WHERE c.partition_no=NEW.partition_no AND c.transaction_id=NEW.transaction_id
    AND c.command_kind='access.agent-verification.reversed' AND c.idempotency_key=NEW.native_receipt_key
    AND c.principal_kind='account' AND c.epoch=NEW.owner_epoch AND c.position=NEW.position
    AND c.xmin::text=pg_current_xact_id()::text AND o.xmin=c.xmin
    AND o.type='com.rezics.access.agent-verification.reversed.v1' AND o.event_seq=0
    AND o.subject=NEW.account_id::text
    AND o.data->>'receiptId'=NEW.reversal_receipt_id::text
    AND o.data->>'verificationReceiptId'=NEW.verification_receipt_id::text
    AND o.data->>'accountId'=NEW.account_id::text
    AND o.data->>'requestedBy'=c.principal_id::text
    AND p.epoch=NEW.owner_epoch AND p.position=NEW.position AND p.write_state='active'
    AND p.moved_to IS NULL AND d.singleton AND d.generation=NEW.domain_generation) THEN
  RAISE EXCEPTION 'Account reversal settlement lacks its original atomic terminal command' USING ERRCODE='23514';
 END IF;
 FOR idx IN 0..1 LOOP
  component := CASE WHEN idx=0 THEN NEW.verified ELSE NEW.reversed END;
  receiving := NEW.receivers->idx;
  SELECT t.* INTO technical FROM access.agent_identity_technical_source t
   JOIN core.agent_identity_inventory i ON i.partition_no=t.source_partition
    AND (i.source_route,i.source_account_id,i.source_direction,i.source_receipt_id)=
        (t.route,t.account_id,t.direction,t.receipt_id)
    AND (i.source_digest,i.source_epoch,i.source_position,i.source_transaction_id)=
        (t.source_digest,t.source_epoch,t.source_position,t.source_transaction_id)
    AND i.domain_generation=t.domain_generation AND i.receiver_epoch=NEW.owner_epoch
    AND i.state='sealed' AND i.native_writer_state='closed'
   JOIN dbos.workflow_writer_fence_domain r ON r.singleton AND r.restore_generation=i.restore_generation
   WHERE t.route=NEW.route AND t.account_id=NEW.account_id
    AND t.direction=CASE WHEN idx=0 THEN 'account-agent.verify' ELSE 'account-agent.unverify' END
    AND t.receipt_id=CASE WHEN idx=0 THEN NEW.verification_receipt_id ELSE NEW.reversal_receipt_id END
    AND r.restore_generation::text=component->>'restoreGeneration'
   FOR SHARE OF t,i,r;
  IF NOT FOUND OR technical.source_digest IS DISTINCT FROM component->>'digest'
   OR jsonb_build_object('partition',technical.source_partition,'epoch',technical.source_epoch,
     'position',technical.source_position::text,'transactionId',technical.source_transaction_id)
       IS DISTINCT FROM component->'source'
   OR jsonb_build_object('partition',technical.source_partition,'epoch',technical.receiving_epoch,
     'position',technical.receiving_position::text,'transactionId',technical.receiving_transaction_id)
       IS DISTINCT FROM receiving
   OR technical.receiving_epoch<>NEW.owner_epoch
   OR NOT EXISTS(SELECT 1 FROM semantic.identity_epoch_receipt_binding b
    JOIN semantic.identity_epoch_receipt_claim c USING(partition_no,receipt_key,generation)
    JOIN semantic.identity_epoch_receipt_claim_commit k USING(partition_no,receipt_key,generation)
    JOIN semantic.identity_epoch_native_commit n ON n.partition_no=k.partition_no
     AND n.transaction_id=k.transaction_id AND n.purpose='admission' AND n.xmin=k.xmin AND c.xmin=k.xmin
    JOIN semantic.identity_epoch_native_commit u ON u.partition_no=b.partition_no
     AND u.transaction_id=b.consumer_undo_transaction_id AND u.purpose='admission'
    JOIN core.partition p ON p.partition_no=b.partition_no AND p.epoch=n.epoch AND p.epoch=u.epoch
     AND p.position>=n.position AND p.position>=u.position AND p.write_state='active' AND p.moved_to IS NULL
    WHERE b.partition_no=NEW.partition_no AND c.receipt=component->'receipt'
     AND b.receipt_key='[' || to_json(component->'receipt'->>'kind')::text || ',' ||
      to_json(component->'receipt'->>'account')::text || ',' || to_json(component->'receipt'->>'receipt')::text || ']'
     AND b.state='accepted' AND b.intent_digest=technical.source_digest AND c.intent_digest=b.intent_digest
     AND c.intent=technical.intent AND b.accepted_job=c.job_id AND b.accepted_epoch=c.job_epoch
     AND c.job_id=technical.accepted_job_id AND c.job_epoch=technical.accepted_job_epoch
     AND c.generation=technical.binding_generation AND k.transaction_id=technical.binding_transaction_id
     AND c.transaction_id=k.transaction_id AND p.epoch=technical.source_epoch
     AND jsonb_build_object('generation',c.generation::text,'transactionId',k.transaction_id,
       'home',c.job_home,'scope',c.scope_digest,'sources',c.sources,
       'job',jsonb_build_object('jobId',c.job_id,'epoch',c.job_epoch::text))=component->'binding'
     AND b.consumer_undo_generation::text=component->>'undoGeneration') THEN
   RAISE EXCEPTION 'Account reversal settlement lacks exact original accepted input/receiver' USING ERRCODE='23514';
  END IF;
 END LOOP;
 -- The independently accepted reversal names the verification's original accepted
 -- job as undo, never its own job. No caller flags or terminal-list inference.
 IF NOT EXISTS(SELECT 1 FROM access.agent_identity_technical_source r
  WHERE r.route=NEW.route AND r.account_id=NEW.account_id AND r.direction='account-agent.unverify'
   AND r.receipt_id=NEW.reversal_receipt_id AND r.intent->>'verificationReceipt'=NEW.verification_receipt_id::text
   AND r.intent->'undoJob'=NEW.verified->'binding'->'job'
   AND r.intent->'undoJob' IS DISTINCT FROM NEW.reversed->'binding'->'job') THEN
  RAISE EXCEPTION 'Account reversal settlement substituted the original undo job' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END; $$;

-- migrate:down
CREATE OR REPLACE FUNCTION access.validate_identity_reversal_settlement() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 component jsonb;
 receiving jsonb;
 technical access.agent_identity_technical_source%ROWTYPE;
 idx integer;
BEGIN
 IF NEW.transaction_id::text IS DISTINCT FROM current_setting('access.identity_reversal_transaction',true)
  OR NOT EXISTS(SELECT 1 FROM core.receipt c JOIN core.outbox o
    ON (o.partition_no,o.epoch,o.position)=(c.partition_no,c.epoch,c.position)
   JOIN core.partition p ON p.partition_no=c.partition_no
   CROSS JOIN core.history_family_domain d
   WHERE c.partition_no=NEW.partition_no AND c.transaction_id=NEW.transaction_id
    AND c.command_kind='access.agent-verification.reversed' AND c.idempotency_key=NEW.native_receipt_key
    AND c.principal_kind='account' AND c.epoch=NEW.owner_epoch AND c.position=NEW.position
    AND c.xmin::text=pg_current_xact_id()::text AND o.xmin=c.xmin
    AND o.type='com.rezics.access.agent-verification.reversed.v1' AND o.event_seq=0
    AND o.subject=NEW.account_id::text
    AND o.data->>'receiptId'=NEW.reversal_receipt_id::text
    AND o.data->>'verificationReceiptId'=NEW.verification_receipt_id::text
    AND o.data->>'accountId'=NEW.account_id::text
    AND o.data->>'requestedBy'=c.principal_id::text
    AND p.epoch=NEW.owner_epoch AND p.position=NEW.position AND p.write_state='active'
    AND p.moved_to IS NULL AND d.singleton AND d.generation=NEW.domain_generation) THEN
  RAISE EXCEPTION 'Account reversal settlement lacks its original atomic terminal command' USING ERRCODE='23514';
 END IF;
 FOR idx IN 0..1 LOOP
  component := CASE WHEN idx=0 THEN NEW.verified ELSE NEW.reversed END;
  receiving := NEW.receivers->idx;
  SELECT * INTO technical FROM access.agent_identity_technical_source t
   WHERE t.route=NEW.route AND t.account_id=NEW.account_id
    AND t.direction=CASE WHEN idx=0 THEN 'account-agent.verify' ELSE 'account-agent.unverify' END
    AND t.receipt_id=CASE WHEN idx=0 THEN NEW.verification_receipt_id ELSE NEW.reversal_receipt_id END;
  IF NOT FOUND OR technical.source_digest IS DISTINCT FROM component->>'digest'
   OR jsonb_build_object('partition',technical.source_partition,'epoch',technical.source_epoch,
     'position',technical.source_position::text,'transactionId',technical.source_transaction_id)
       IS DISTINCT FROM component->'source'
   OR jsonb_build_object('partition',technical.source_partition,'epoch',technical.receiving_epoch,
     'position',technical.receiving_position::text,'transactionId',technical.receiving_transaction_id)
       IS DISTINCT FROM receiving
   OR technical.domain_generation<>NEW.domain_generation OR technical.receiving_epoch<>NEW.owner_epoch
   OR NOT EXISTS(SELECT 1 FROM semantic.identity_epoch_receipt_binding b
    JOIN semantic.identity_epoch_receipt_claim c USING(partition_no,receipt_key,generation)
    JOIN semantic.identity_epoch_receipt_claim_commit k USING(partition_no,receipt_key,generation)
    JOIN semantic.identity_epoch_native_commit n ON n.partition_no=k.partition_no
     AND n.transaction_id=k.transaction_id AND n.purpose='admission' AND n.xmin=k.xmin AND c.xmin=k.xmin
    JOIN semantic.identity_epoch_native_commit u ON u.partition_no=b.partition_no
     AND u.transaction_id=b.consumer_undo_transaction_id AND u.purpose='admission'
    JOIN core.partition p ON p.partition_no=b.partition_no AND p.epoch=n.epoch AND p.epoch=u.epoch
     AND p.position>=n.position AND p.position>=u.position AND p.write_state='active' AND p.moved_to IS NULL
    WHERE b.partition_no=NEW.partition_no AND c.receipt=component->'receipt'
     AND b.receipt_key='[' || to_json(component->'receipt'->>'kind')::text || ',' ||
      to_json(component->'receipt'->>'account')::text || ',' || to_json(component->'receipt'->>'receipt')::text || ']'
     AND b.state='accepted' AND b.intent_digest=technical.source_digest AND c.intent_digest=b.intent_digest
     AND c.intent=technical.intent AND b.accepted_job=c.job_id AND b.accepted_epoch=c.job_epoch
     AND c.job_id=technical.accepted_job_id AND c.job_epoch=technical.accepted_job_epoch
     AND c.generation=technical.binding_generation AND k.transaction_id=technical.binding_transaction_id
     AND c.transaction_id=k.transaction_id AND p.epoch=technical.source_epoch
     AND jsonb_build_object('generation',c.generation::text,'transactionId',k.transaction_id,
       'home',c.job_home,'scope',c.scope_digest,'sources',c.sources,
       'job',jsonb_build_object('jobId',c.job_id,'epoch',c.job_epoch::text))=component->'binding'
     AND b.consumer_undo_generation::text=component->>'undoGeneration'
     AND NEW.domain_generation::text=component->>'restoreGeneration') THEN
   RAISE EXCEPTION 'Account reversal settlement lacks exact original accepted input/receiver' USING ERRCODE='23514';
  END IF;
 END LOOP;
 -- The independently accepted reversal names the verification's original accepted
 -- job as undo, never its own job. No caller flags or terminal-list inference.
 IF NOT EXISTS(SELECT 1 FROM access.agent_identity_technical_source r
  WHERE r.route=NEW.route AND r.account_id=NEW.account_id AND r.direction='account-agent.unverify'
   AND r.receipt_id=NEW.reversal_receipt_id AND r.intent->>'verificationReceipt'=NEW.verification_receipt_id::text
   AND r.intent->'undoJob'=NEW.verified->'binding'->'job'
   AND r.intent->'undoJob' IS DISTINCT FROM NEW.reversed->'binding'->'job') THEN
  RAISE EXCEPTION 'Account reversal settlement substituted the original undo job' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END; $$;
