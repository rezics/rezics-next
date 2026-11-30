-- migrate:up
DO $migration$
DECLARE
  body text := pg_get_functiondef('semantic.enroll_context_role_provenance(integer,bigint,uuid,uuid,uuid,text,text,text,uuid,uuid,uuid)'::regprocedure);
  prior text := $before$ IF native_tx IS NULL OR NOT ((p_source_transaction=native_tx AND NOT stage_commit) OR EXISTS(
   SELECT 1 FROM editorial.write_basis b WHERE b.partition_no=p_route/16 AND b.transaction_id=p_source_transaction))
 OR (p_grant_transaction IS NOT NULL AND (p_grant_transaction<>native_tx OR stage_commit) AND NOT EXISTS($before$;
BEGIN
  IF cardinality(string_to_array(body,prior)) <> 2 THEN
    RAISE EXCEPTION 'Unexpected Context role source validation';
  END IF;
  EXECUTE replace(body,prior,$after$ -- Before the command writes its editorial basis, only its genuine locked Access
 -- occurrence can claim the current transaction. The deferred receipt checks the final fence.
 IF stage_commit AND (p_source_transaction=native_tx OR p_grant_transaction=native_tx)
 AND NOT EXISTS (
   SELECT FROM access.lock_resource_role_provenance(p_route,p_occurrence) o
   WHERE o.resource_type='semantic.context' AND
     (o.resource_id,o.original_creator,o.account_id,o.grant_role,o.valid::text,o.side,o.grant_transaction,o.source_transaction)
     IS NOT DISTINCT FROM
     (p_resource_id,p_original_creator,p_account_id,p_grant_role,p_valid,p_side,p_grant_transaction,p_source_transaction)
 ) THEN RETURN QUERY SELECT 'pending'::text,NULL::bigint; RETURN; END IF;
 IF native_tx IS NULL OR NOT (p_source_transaction=native_tx OR EXISTS(
   SELECT 1 FROM editorial.write_basis b WHERE b.partition_no=p_route/16 AND b.transaction_id=p_source_transaction))
 OR (p_grant_transaction IS NOT NULL AND p_grant_transaction<>native_tx AND NOT EXISTS($after$);
END;
$migration$;

-- migrate:down
DO $migration$
DECLARE
  body text := pg_get_functiondef('semantic.enroll_context_role_provenance(integer,bigint,uuid,uuid,uuid,text,text,text,uuid,uuid,uuid)'::regprocedure);
  prior text := $before$ -- Before the command writes its editorial basis, only its genuine locked Access
 -- occurrence can claim the current transaction. The deferred receipt checks the final fence.
 IF stage_commit AND (p_source_transaction=native_tx OR p_grant_transaction=native_tx)
 AND NOT EXISTS (
   SELECT FROM access.lock_resource_role_provenance(p_route,p_occurrence) o
   WHERE o.resource_type='semantic.context' AND
     (o.resource_id,o.original_creator,o.account_id,o.grant_role,o.valid::text,o.side,o.grant_transaction,o.source_transaction)
     IS NOT DISTINCT FROM
     (p_resource_id,p_original_creator,p_account_id,p_grant_role,p_valid,p_side,p_grant_transaction,p_source_transaction)
 ) THEN RETURN QUERY SELECT 'pending'::text,NULL::bigint; RETURN; END IF;
 IF native_tx IS NULL OR NOT (p_source_transaction=native_tx OR EXISTS(
   SELECT 1 FROM editorial.write_basis b WHERE b.partition_no=p_route/16 AND b.transaction_id=p_source_transaction))
 OR (p_grant_transaction IS NOT NULL AND p_grant_transaction<>native_tx AND NOT EXISTS($before$;
BEGIN
  IF cardinality(string_to_array(body,prior)) <> 2 THEN
    RAISE EXCEPTION 'Unexpected Context role source validation';
  END IF;
  EXECUTE replace(body,prior,$after$ IF native_tx IS NULL OR NOT ((p_source_transaction=native_tx AND NOT stage_commit) OR EXISTS(
   SELECT 1 FROM editorial.write_basis b WHERE b.partition_no=p_route/16 AND b.transaction_id=p_source_transaction))
 OR (p_grant_transaction IS NOT NULL AND (p_grant_transaction<>native_tx OR stage_commit) AND NOT EXISTS($after$);
END;
$migration$;
