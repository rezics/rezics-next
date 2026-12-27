-- migrate:up
-- Only the exact bound operation can retain a terminal decision. No job data or replay cursor.
ALTER TABLE content.operation ADD COLUMN terminal_proof jsonb;

CREATE FUNCTION content.operation_terminal(wid text, proof jsonb, require_live boolean) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF wid IS NULL THEN RETURN false; END IF;
  IF proof IS NOT NULL THEN
    -- The source guard admits a proof only while this exact terminal status
    -- exists. Keep the writer and restore locks through party minimization.
    PERFORM 1 FROM dbos.workflow_writer_fence_domain d
    JOIN dbos.workflow_writer_fences f ON f.workflow_uuid=wid
    WHERE d.singleton AND f.generation=2 AND proof=jsonb_build_object(
      'status',proof->>'status','domain',d.restore_generation,
      'closure',f.closure_id,'closedAt',f.closed_at::text)
      AND proof->>'status' IN ('SUCCESS','ERROR','CANCELLED','MAX_RECOVERY_ATTEMPTS_EXCEEDED')
    FOR SHARE OF d,f;
    IF NOT FOUND THEN RETURN false; END IF;
    IF NOT require_live THEN RETURN true; END IF;
  END IF;
  PERFORM 1 FROM dbos.workflow_status s
  WHERE s.workflow_uuid=wid AND s.application_name='rezics-kernel' AND s.name='content.authorErase'
    AND s.status IN ('SUCCESS','ERROR','CANCELLED','MAX_RECOVERY_ATTEMPTS_EXCEEDED')
    AND (proof IS NULL OR (s.status=proof->>'status' AND s.completed_at IS NOT NULL))
  FOR SHARE OF s;
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION content.guard_operation_identity() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Operation identity must survive erasure' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.terminal_proof IS NOT NULL OR num_nonnulls(NEW.native_workflow_id, NEW.source_epoch, NEW.source_partition,
        NEW.source_position, NEW.source_event_index) <> 0 THEN
      RAISE EXCEPTION 'Operation source is bound only after recording' USING ERRCODE = '23514';
    END IF;
  ELSE
    IF NEW.terminal_proof IS DISTINCT FROM OLD.terminal_proof THEN
      IF OLD.terminal_proof IS NOT NULL
        OR (to_jsonb(OLD) - 'terminal_proof') IS DISTINCT FROM (to_jsonb(NEW) - 'terminal_proof')
        OR NOT content.operation_terminal(OLD.native_workflow_id,NEW.terminal_proof,true) THEN
        RAISE EXCEPTION 'Operation needs its original terminal writer proof' USING ERRCODE = '23514';
      END IF;
      RETURN NEW;
    END IF;
    IF (to_jsonb(NEW) - ARRAY['native_workflow_id','source_epoch','source_partition','source_position','source_event_index'])
        IS DISTINCT FROM
        (to_jsonb(OLD) - ARRAY['native_workflow_id','source_epoch','source_partition','source_position','source_event_index']) THEN
      IF (to_jsonb(NEW) - ARRAY['native_workflow_id','source_epoch','source_partition','source_position','source_event_index',
          'initiator_account_id','author_account_id','actor_account_id','original_operator_account_id','actor_client_id','actor_requested_by'])
          IS DISTINCT FROM
          (to_jsonb(OLD) - ARRAY['native_workflow_id','source_epoch','source_partition','source_position','source_event_index',
          'initiator_account_id','author_account_id','actor_account_id','original_operator_account_id','actor_client_id','actor_requested_by'])
        OR (NEW.initiator_account_id IS NOT NULL AND NEW.initiator_account_id IS DISTINCT FROM OLD.initiator_account_id)
        OR (NEW.author_account_id IS NOT NULL AND NEW.author_account_id IS DISTINCT FROM OLD.author_account_id)
        OR (NEW.actor_account_id IS NOT NULL AND NEW.actor_account_id IS DISTINCT FROM OLD.actor_account_id)
        OR (NEW.original_operator_account_id IS NOT NULL AND NEW.original_operator_account_id IS DISTINCT FROM OLD.original_operator_account_id)
        OR (NEW.actor_client_id IS NOT NULL AND NEW.actor_client_id IS DISTINCT FROM OLD.actor_client_id)
        OR (NEW.actor_requested_by IS NOT NULL AND NEW.actor_requested_by IS DISTINCT FROM OLD.actor_requested_by)
        OR NOT content.operation_terminal(OLD.native_workflow_id,OLD.terminal_proof,false) THEN
        RAISE EXCEPTION 'Operation identity and source binding are immutable' USING ERRCODE = '23514';
      END IF;
    END IF;
    IF OLD.native_workflow_id IS NOT NULL AND ROW(NEW.native_workflow_id, NEW.source_epoch,
        NEW.source_partition, NEW.source_position, NEW.source_event_index) IS DISTINCT FROM
        ROW(OLD.native_workflow_id, OLD.source_epoch, OLD.source_partition, OLD.source_position, OLD.source_event_index) THEN
      RAISE EXCEPTION 'Operation identity and source binding are immutable' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- migrate:down
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM content.operation WHERE terminal_proof IS NOT NULL) THEN
    RAISE EXCEPTION 'Retained operation proofs cannot be discarded';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION content.guard_operation_identity() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Operation identity must survive erasure' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF num_nonnulls(NEW.native_workflow_id, NEW.source_epoch, NEW.source_partition,
        NEW.source_position, NEW.source_event_index) <> 0 THEN
      RAISE EXCEPTION 'Operation source is bound only after recording' USING ERRCODE = '23514';
    END IF;
  ELSE
    IF (to_jsonb(NEW) - ARRAY['native_workflow_id','source_epoch','source_partition','source_position','source_event_index'])
        IS DISTINCT FROM
        (to_jsonb(OLD) - ARRAY['native_workflow_id','source_epoch','source_partition','source_position','source_event_index']) THEN
      IF (to_jsonb(NEW) - ARRAY['native_workflow_id','source_epoch','source_partition','source_position','source_event_index',
          'initiator_account_id','author_account_id','actor_account_id','original_operator_account_id','actor_client_id','actor_requested_by'])
          IS DISTINCT FROM
          (to_jsonb(OLD) - ARRAY['native_workflow_id','source_epoch','source_partition','source_position','source_event_index',
          'initiator_account_id','author_account_id','actor_account_id','original_operator_account_id','actor_client_id','actor_requested_by'])
        OR (NEW.initiator_account_id IS NOT NULL AND NEW.initiator_account_id IS DISTINCT FROM OLD.initiator_account_id)
        OR (NEW.author_account_id IS NOT NULL AND NEW.author_account_id IS DISTINCT FROM OLD.author_account_id)
        OR (NEW.actor_account_id IS NOT NULL AND NEW.actor_account_id IS DISTINCT FROM OLD.actor_account_id)
        OR (NEW.original_operator_account_id IS NOT NULL AND NEW.original_operator_account_id IS DISTINCT FROM OLD.original_operator_account_id)
        OR (NEW.actor_client_id IS NOT NULL AND NEW.actor_client_id IS DISTINCT FROM OLD.actor_client_id)
        OR (NEW.actor_requested_by IS NOT NULL AND NEW.actor_requested_by IS DISTINCT FROM OLD.actor_requested_by)
        OR OLD.native_workflow_id IS NULL
        OR NOT EXISTS (SELECT 1 FROM dbos.workflow_status WHERE workflow_uuid=OLD.native_workflow_id
          AND status IN ('SUCCESS','ERROR','CANCELLED','MAX_RECOVERY_ATTEMPTS_EXCEEDED')) THEN
        RAISE EXCEPTION 'Operation identity and source binding are immutable' USING ERRCODE = '23514';
      END IF;
    END IF;
    IF OLD.native_workflow_id IS NOT NULL AND ROW(NEW.native_workflow_id, NEW.source_epoch,
        NEW.source_partition, NEW.source_position, NEW.source_event_index) IS DISTINCT FROM
        ROW(OLD.native_workflow_id, OLD.source_epoch, OLD.source_partition, OLD.source_position, OLD.source_event_index) THEN
      RAISE EXCEPTION 'Operation identity and source binding are immutable' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP FUNCTION content.operation_terminal(text,jsonb,boolean);
ALTER TABLE content.operation DROP COLUMN terminal_proof;
