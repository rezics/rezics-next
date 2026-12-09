-- migrate:up
-- Keep the exact revision pair while allowing repeated changes within the same pending state to use HOT.
DROP INDEX semantic.identity_epoch_dirty_pending, semantic.identity_epoch_member_dirty_pending;
ALTER TABLE semantic.identity_epoch_dirty
  ADD COLUMN pending boolean GENERATED ALWAYS AS (revision > captured_revision) STORED;
ALTER TABLE semantic.identity_epoch_member_dirty
  ADD COLUMN pending boolean GENERATED ALWAYS AS (revision > captured_revision) STORED;
CREATE INDEX identity_epoch_dirty_pending ON semantic.identity_epoch_dirty (route, original) WHERE pending;
CREATE INDEX identity_epoch_member_dirty_pending ON semantic.identity_epoch_member_dirty (route, terminal, original) WHERE pending;

CREATE OR REPLACE FUNCTION semantic.ack_identity_epoch_empty_bootstrap(p_home integer, p_export uuid, p_received uuid, p_epoch integer, p_position bigint, p_tx uuid) RETURNS TABLE(applied boolean, sealed boolean)
    LANGUAGE plpgsql
    AS $$
DECLARE owner record; saved record;
BEGIN
  SELECT page.*,page.xmin page_xmin INTO saved FROM semantic.identity_epoch_bootstrap_page page
    WHERE partition_no=p_home AND transaction_id=p_export FOR UPDATE;
  IF NOT FOUND OR saved.generation<>1 OR saved.phase<>'member-dirty' OR NOT saved.caught_up
    THEN RAISE EXCEPTION 'identity_epoch_bootstrap_custody_unavailable'; END IF;
  IF saved.acknowledged THEN RETURN QUERY SELECT false,false; RETURN; END IF;
  PERFORM 1 FROM semantic.identity_epoch_bootstrap_home
    WHERE partition_no=p_home AND generation=1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'identity_epoch_bootstrap_custody_unavailable'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM semantic.identity_epoch_bootstrap_basis b
    JOIN semantic.identity_epoch_native_commit c ON
      (c.partition_no,c.transaction_id,c.epoch,c.position)=(b.partition_no,b.transaction_id,b.native_epoch,b.native_position)
    JOIN semantic.identity_epoch_bootstrap_custody custody ON custody.partition_no=b.partition_no
      AND custody.source_partition=b.source_partition AND custody.source_generation=b.source_generation AND custody.stage='add'
    JOIN semantic.identity_epoch_native_commit source ON source.partition_no=b.partition_no AND source.transaction_id=b.source_transaction_id
    WHERE b.partition_no=p_home AND b.source_partition=p_home AND b.source_generation=1
      AND b.source_transaction_id=p_export AND b.transaction_id=p_received AND b.native_epoch=p_epoch AND b.native_position=p_position
      AND c.purpose='bootstrap' AND c.xmin=b.xmin AND custody.xmin=b.xmin
      AND custody.native_transaction_id=p_export AND custody.native_epoch=source.epoch AND custody.native_position=source.position
      AND source.purpose='bootstrap' AND source.epoch=p_epoch AND source.xmin=saved.page_xmin
  ) OR EXISTS (SELECT 1 FROM semantic.identity_epoch_bootstrap_row WHERE partition_no=p_home AND transaction_id=p_export)
    THEN RAISE EXCEPTION 'identity_epoch_bootstrap_custody_unavailable'; END IF;
  SELECT * INTO owner FROM core.partition WHERE partition_no=p_home AND write_state='active'
    AND epoch=p_epoch AND position>=p_position FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'identity_epoch_bootstrap_custody_unavailable'; END IF;
  INSERT INTO semantic.identity_epoch_native_commit(partition_no,transaction_id,epoch,position,purpose)
    VALUES(p_home,p_tx,owner.epoch,owner.position+1,'bootstrap');
  UPDATE semantic.identity_epoch_bootstrap_page SET acknowledged=true
    WHERE partition_no=p_home AND transaction_id=p_export;
  UPDATE semantic.identity_epoch_bootstrap_home SET sealed_generation=1,needs_work=false,
    sealed_transaction_id=p_tx,sealed_epoch=owner.epoch,sealed_position=owner.position+1
    WHERE partition_no=p_home AND owner_epoch=owner.epoch
      AND NOT EXISTS (SELECT 1 FROM semantic.identity_epoch_dirty
        WHERE route BETWEEN p_home*16 AND p_home*16+15 AND pending)
      AND NOT EXISTS (SELECT 1 FROM semantic.identity_epoch_member_dirty
        WHERE route BETWEEN p_home*16 AND p_home*16+15 AND pending);
  RETURN QUERY SELECT true,FOUND;
END; $$;

-- migrate:down
CREATE OR REPLACE FUNCTION semantic.ack_identity_epoch_empty_bootstrap(p_home integer, p_export uuid, p_received uuid, p_epoch integer, p_position bigint, p_tx uuid) RETURNS TABLE(applied boolean, sealed boolean)
    LANGUAGE plpgsql
    AS $$
DECLARE owner record; saved record;
BEGIN
  SELECT page.*,page.xmin page_xmin INTO saved FROM semantic.identity_epoch_bootstrap_page page
    WHERE partition_no=p_home AND transaction_id=p_export FOR UPDATE;
  IF NOT FOUND OR saved.generation<>1 OR saved.phase<>'member-dirty' OR NOT saved.caught_up
    THEN RAISE EXCEPTION 'identity_epoch_bootstrap_custody_unavailable'; END IF;
  IF saved.acknowledged THEN RETURN QUERY SELECT false,false; RETURN; END IF;
  PERFORM 1 FROM semantic.identity_epoch_bootstrap_home
    WHERE partition_no=p_home AND generation=1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'identity_epoch_bootstrap_custody_unavailable'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM semantic.identity_epoch_bootstrap_basis b
    JOIN semantic.identity_epoch_native_commit c ON
      (c.partition_no,c.transaction_id,c.epoch,c.position)=(b.partition_no,b.transaction_id,b.native_epoch,b.native_position)
    JOIN semantic.identity_epoch_bootstrap_custody custody ON custody.partition_no=b.partition_no
      AND custody.source_partition=b.source_partition AND custody.source_generation=b.source_generation AND custody.stage='add'
    JOIN semantic.identity_epoch_native_commit source ON source.partition_no=b.partition_no AND source.transaction_id=b.source_transaction_id
    WHERE b.partition_no=p_home AND b.source_partition=p_home AND b.source_generation=1
      AND b.source_transaction_id=p_export AND b.transaction_id=p_received AND b.native_epoch=p_epoch AND b.native_position=p_position
      AND c.purpose='bootstrap' AND c.xmin=b.xmin AND custody.xmin=b.xmin
      AND custody.native_transaction_id=p_export AND custody.native_epoch=source.epoch AND custody.native_position=source.position
      AND source.purpose='bootstrap' AND source.epoch=p_epoch AND source.xmin=saved.page_xmin
  ) OR EXISTS (SELECT 1 FROM semantic.identity_epoch_bootstrap_row WHERE partition_no=p_home AND transaction_id=p_export)
    THEN RAISE EXCEPTION 'identity_epoch_bootstrap_custody_unavailable'; END IF;
  SELECT * INTO owner FROM core.partition WHERE partition_no=p_home AND write_state='active'
    AND epoch=p_epoch AND position>=p_position FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'identity_epoch_bootstrap_custody_unavailable'; END IF;
  INSERT INTO semantic.identity_epoch_native_commit(partition_no,transaction_id,epoch,position,purpose)
    VALUES(p_home,p_tx,owner.epoch,owner.position+1,'bootstrap');
  UPDATE semantic.identity_epoch_bootstrap_page SET acknowledged=true
    WHERE partition_no=p_home AND transaction_id=p_export;
  UPDATE semantic.identity_epoch_bootstrap_home SET sealed_generation=1,needs_work=false,
    sealed_transaction_id=p_tx,sealed_epoch=owner.epoch,sealed_position=owner.position+1
    WHERE partition_no=p_home AND owner_epoch=owner.epoch
      AND NOT EXISTS (SELECT 1 FROM semantic.identity_epoch_dirty
        WHERE route BETWEEN p_home*16 AND p_home*16+15 AND revision>captured_revision)
      AND NOT EXISTS (SELECT 1 FROM semantic.identity_epoch_member_dirty
        WHERE route BETWEEN p_home*16 AND p_home*16+15 AND revision>captured_revision);
  RETURN QUERY SELECT true,FOUND;
END; $$;

DROP INDEX semantic.identity_epoch_dirty_pending, semantic.identity_epoch_member_dirty_pending;
ALTER TABLE semantic.identity_epoch_dirty DROP COLUMN pending;
ALTER TABLE semantic.identity_epoch_member_dirty DROP COLUMN pending;
CREATE INDEX identity_epoch_dirty_pending ON semantic.identity_epoch_dirty (route, original) WHERE revision > captured_revision;
CREATE INDEX identity_epoch_member_dirty_pending ON semantic.identity_epoch_member_dirty (route, terminal, original) WHERE revision > captured_revision;
