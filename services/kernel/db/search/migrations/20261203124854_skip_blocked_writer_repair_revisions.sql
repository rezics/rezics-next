-- migrate:up
-- Subject winner verification refuses any live writer token. Dispatch and
-- receipt retention preserve that refusal under the same native custody.
-- Discovery also uses this revision as a replacement receipt.
CREATE OR REPLACE TRIGGER public_filter_repair_writer_revision
AFTER INSERT OR DELETE ON search.identity_writer
FOR EACH ROW EXECUTE FUNCTION search.mark_public_filter_repair_writer();

CREATE TRIGGER public_filter_repair_writer_update_revision
AFTER UPDATE ON search.identity_writer
FOR EACH ROW WHEN (
  OLD.writer_token IS NULL OR NEW.writer_token IS NULL
  OR OLD.physical_target !~ 'subjects-g[1-9][0-9]*$'
  OR (OLD.partition_no,OLD.physical_target,OLD.original_id,OLD.incarnation,OLD.owner_epoch,OLD.closed_job)
    IS DISTINCT FROM (NEW.partition_no,NEW.physical_target,NEW.original_id,NEW.incarnation,NEW.owner_epoch,NEW.closed_job)
) EXECUTE FUNCTION search.mark_public_filter_repair_writer();

-- Winner verification reads gate custody. The enrollment counter belongs to
-- the separate native publication barrier; the writer change carries its own revision.
CREATE OR REPLACE TRIGGER public_filter_repair_gate_revision
AFTER INSERT OR DELETE ON search.identity_writer_gate
FOR EACH ROW EXECUTE FUNCTION search.mark_public_filter_repair_writer();

CREATE TRIGGER public_filter_repair_gate_update_revision
AFTER UPDATE OF
  partition_no,physical_target,consumer,incarnation,owner_epoch,write_alias,closed_token,enrollment_generation,fence_generation
ON search.identity_writer_gate
FOR EACH ROW WHEN (
  OLD.physical_target !~ 'subjects-g[1-9][0-9]*$'
  OR (OLD.partition_no,OLD.physical_target,OLD.consumer,OLD.incarnation,OLD.owner_epoch,OLD.write_alias,
      OLD.closed_token,OLD.fence_generation)
    IS DISTINCT FROM (NEW.partition_no,NEW.physical_target,NEW.consumer,NEW.incarnation,NEW.owner_epoch,NEW.write_alias,
      NEW.closed_token,NEW.fence_generation)
) EXECUTE FUNCTION search.mark_public_filter_repair_writer();

-- migrate:down
DROP TRIGGER public_filter_repair_writer_update_revision ON search.identity_writer;
DROP TRIGGER public_filter_repair_gate_update_revision ON search.identity_writer_gate;

CREATE OR REPLACE TRIGGER public_filter_repair_writer_revision
AFTER INSERT OR UPDATE OR DELETE ON search.identity_writer
FOR EACH ROW EXECUTE FUNCTION search.mark_public_filter_repair_writer();

CREATE OR REPLACE TRIGGER public_filter_repair_gate_revision
AFTER INSERT OR DELETE OR UPDATE OF
  partition_no,physical_target,consumer,incarnation,owner_epoch,write_alias,closed_token,enrollment_generation,fence_generation
ON search.identity_writer_gate
FOR EACH ROW EXECUTE FUNCTION search.mark_public_filter_repair_writer();
