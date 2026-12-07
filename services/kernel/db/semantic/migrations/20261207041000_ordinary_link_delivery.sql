-- migrate:up
CREATE INDEX semantic_link_input_pending_idx ON core.outbox (partition_no, epoch, position)
  WHERE type = 'com.rezics.semantic.links.changed.v1' AND payload_state = 'present';

CREATE TABLE semantic.ordinary_link_delivery (
  partition_no integer NOT NULL CHECK (partition_no BETWEEN 0 AND 4095),
  origin_epoch integer NOT NULL CHECK (origin_epoch > 0),
  origin_position bigint NOT NULL CHECK (origin_position > 0),
  envelope_id uuid NOT NULL,
  page_key text NOT NULL CHECK (page_key = 'complete' OR page_key ~ '^(in|out):[0-9]+:[0-9]+$'),
  receiver_partition integer NOT NULL CHECK (receiver_partition BETWEEN 0 AND 4095),
  receiver_epoch integer NOT NULL CHECK (receiver_epoch > 0),
  receiver_position bigint NOT NULL CHECK (receiver_position > 0),
  receiver_transaction_id uuid NOT NULL,
  PRIMARY KEY (partition_no, origin_epoch, origin_position, page_key)
);

CREATE FUNCTION semantic.release_ordinary_link_delivery() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM semantic.ordinary_link_delivery AS received
  WHERE received.partition_no = NEW.partition_no
    AND (received.origin_epoch, received.origin_position) > (COALESCE(OLD.epoch, 0), OLD.position)
    AND (received.origin_epoch, received.origin_position) <= (NEW.epoch, NEW.position);
  RETURN NEW;
END;
$$;

CREATE TRIGGER release_ordinary_link_delivery AFTER UPDATE OF epoch, position ON core.consumer_checkpoint
FOR EACH ROW WHEN (
  NEW.consumer = 'semantic_links' AND (NEW.epoch, NEW.position) > (COALESCE(OLD.epoch, 0), OLD.position)
) EXECUTE FUNCTION semantic.release_ordinary_link_delivery();

-- migrate:down
DROP TRIGGER release_ordinary_link_delivery ON core.consumer_checkpoint;
DROP FUNCTION semantic.release_ordinary_link_delivery();
DROP TABLE semantic.ordinary_link_delivery;
DROP INDEX core.semantic_link_input_pending_idx;
