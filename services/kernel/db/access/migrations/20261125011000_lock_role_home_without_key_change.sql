-- migrate:up
-- Delivery serializes home changes and validates its own occurrence. Concurrent
-- foreign keys may reference the same stable partition number.
CREATE OR REPLACE FUNCTION access.lock_resource_role_provenance(p_route integer,p_occurrence bigint)
 RETURNS SETOF access.resource_role_provenance LANGUAGE plpgsql AS $$
DECLARE source access.resource_role_provenance;
BEGIN
 IF p_route IS NULL OR p_route NOT BETWEEN 0 AND 65535 OR p_occurrence IS NULL OR p_occurrence<=0 THEN
   RAISE EXCEPTION 'Invalid native role occurrence key' USING ERRCODE='22023';
 END IF;
 PERFORM 1 FROM core.partition WHERE partition_no=p_route/16 AND write_state='active' FOR NO KEY UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Native Context home unavailable' USING ERRCODE='40001'; END IF;
 SELECT * INTO source FROM access.resource_role_provenance
   WHERE route=p_route AND occurrence=p_occurrence FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 IF source.route<>(get_byte(uuid_send(source.resource_id),10)*256+get_byte(uuid_send(source.resource_id),11))
    OR source.source_transaction='00000000-0000-0000-0000-000000000000'::uuid
    OR (source.side='creator' AND (source.account_id<>source.original_creator OR source.grant_role<>''
        OR source.grant_transaction IS NOT NULL OR source.valid IS NOT NULL))
    OR (source.side IN ('new','former') AND (source.grant_transaction IS NULL OR source.valid IS NULL)) THEN
   RAISE EXCEPTION 'Invalid native role occurrence provenance' USING ERRCODE='23514';
 END IF;
 RETURN NEXT source;
END; $$;

-- migrate:down
CREATE OR REPLACE FUNCTION access.lock_resource_role_provenance(p_route integer,p_occurrence bigint)
 RETURNS SETOF access.resource_role_provenance LANGUAGE plpgsql AS $$
DECLARE source access.resource_role_provenance;
BEGIN
 IF p_route IS NULL OR p_route NOT BETWEEN 0 AND 65535 OR p_occurrence IS NULL OR p_occurrence<=0 THEN
   RAISE EXCEPTION 'Invalid native role occurrence key' USING ERRCODE='22023';
 END IF;
 PERFORM 1 FROM core.partition WHERE partition_no=p_route/16 AND write_state='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Native Context home unavailable' USING ERRCODE='40001'; END IF;
 SELECT * INTO source FROM access.resource_role_provenance
   WHERE route=p_route AND occurrence=p_occurrence FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 IF source.route<>(get_byte(uuid_send(source.resource_id),10)*256+get_byte(uuid_send(source.resource_id),11))
    OR source.source_transaction='00000000-0000-0000-0000-000000000000'::uuid
    OR (source.side='creator' AND (source.account_id<>source.original_creator OR source.grant_role<>''
        OR source.grant_transaction IS NOT NULL OR source.valid IS NOT NULL))
    OR (source.side IN ('new','former') AND (source.grant_transaction IS NULL OR source.valid IS NULL)) THEN
   RAISE EXCEPTION 'Invalid native role occurrence provenance' USING ERRCODE='23514';
 END IF;
 RETURN NEXT source;
END; $$;
