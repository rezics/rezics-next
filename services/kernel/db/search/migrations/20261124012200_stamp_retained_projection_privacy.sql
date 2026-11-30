-- migrate:up
-- Complete retained projections depend on the original privacy heads, independently
-- of another consumer replacing the mutable projection build for the same Subject.
INSERT INTO search.public_filter_repair_authority(physical_target,lane)
SELECT '@privacy',lane FROM generate_series(0,3) lane;

CREATE TRIGGER public_filter_repair_privacy_lifetime AFTER INSERT OR DELETE ON semantic.public_filter_privacy_head
  FOR EACH ROW EXECUTE FUNCTION search.mark_public_filter_repair_source_change('@privacy');
CREATE TRIGGER public_filter_repair_privacy_revision AFTER UPDATE OF partition_no,position,owner_epoch ON semantic.public_filter_privacy_head
  FOR EACH ROW WHEN ((OLD.partition_no,OLD.position,OLD.owner_epoch) IS DISTINCT FROM (NEW.partition_no,NEW.position,NEW.owner_epoch))
  EXECUTE FUNCTION search.mark_public_filter_repair_source_change('@privacy');

-- migrate:down
-- A later reinstall starts new privacy counters. Invalidate proofs from this
-- lifetime even if no worker ran while these observation triggers were absent.
UPDATE search.public_filter_repair_authority SET revision=revision+1 WHERE physical_target='';
DROP TRIGGER public_filter_repair_privacy_revision ON semantic.public_filter_privacy_head;
DROP TRIGGER public_filter_repair_privacy_lifetime ON semantic.public_filter_privacy_head;
DELETE FROM search.public_filter_repair_authority WHERE physical_target='@privacy';
