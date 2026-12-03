-- migrate:up
-- Enrollment already invalidates checked winners. An acknowledged pending
-- Subject writer cannot have passed a winner check at that new revision.
-- Keep its clock when the same ordinary attempt publishes its settled visibility.
CREATE OR REPLACE TRIGGER public_filter_repair_writer_update_revision
AFTER UPDATE ON search.identity_writer
FOR EACH ROW WHEN (
  OLD.writer_token IS NULL
  OR OLD.physical_target !~ 'subjects-g[1-9][0-9]*$'
  OR (OLD.partition_no,OLD.physical_target,OLD.original_id,OLD.incarnation,OLD.owner_epoch,OLD.closed_job)
    IS DISTINCT FROM (NEW.partition_no,NEW.physical_target,NEW.original_id,NEW.incarnation,NEW.owner_epoch,NEW.closed_job)
  OR (NEW.writer_token IS NULL AND (
    OLD.dispatch_state='dispatched' AND OLD.relay_intent IS NOT NULL AND OLD.relay_receipt IS NOT NULL
    AND NEW.dispatch_state='settled' AND NEW.relay_intent IS NULL AND NEW.relay_receipt IS NULL
    AND ROW(OLD.repair_locator,OLD.repair_action,OLD.repair_receipt,OLD.repair_account) IS NULL
    AND ROW(NEW.repair_locator,NEW.repair_action,NEW.repair_receipt,NEW.repair_account) IS NULL
    AND (OLD.writer_transaction_id,OLD.writer_position)
      IS NOT DISTINCT FROM (NEW.writer_transaction_id,NEW.writer_position)
    AND NEW.source_position>=OLD.writer_position
    AND NEW.visible_transaction_id=NEW.settled_transaction_id
    AND NEW.visible_position=NEW.settled_position
    AND NEW.visible_position>NEW.source_position
  ) IS NOT TRUE)
) EXECUTE FUNCTION search.mark_public_filter_repair_writer();

-- migrate:down
CREATE OR REPLACE TRIGGER public_filter_repair_writer_update_revision
AFTER UPDATE ON search.identity_writer
FOR EACH ROW WHEN (
  OLD.writer_token IS NULL OR NEW.writer_token IS NULL
  OR OLD.physical_target !~ 'subjects-g[1-9][0-9]*$'
  OR (OLD.partition_no,OLD.physical_target,OLD.original_id,OLD.incarnation,OLD.owner_epoch,OLD.closed_job)
    IS DISTINCT FROM (NEW.partition_no,NEW.physical_target,NEW.original_id,NEW.incarnation,NEW.owner_epoch,NEW.closed_job)
) EXECUTE FUNCTION search.mark_public_filter_repair_writer();
