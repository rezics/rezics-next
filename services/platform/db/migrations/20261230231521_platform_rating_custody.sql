-- migrate:up
-- Standalone Platform has no Rating projector. A transferred store can still
-- carry tasks. Seek those tasks without scanning unrelated effect history.
CREATE INDEX platform_rating_delivery_pending ON core.history_event_consumer (consumer)
  WHERE state IN ('open','transferred') AND (consumer='rating' OR left(consumer,7)='rating_');

CREATE INDEX platform_rating_work_pending ON core.history_work (owner)
  WHERE state<>'retired' AND (owner IS NULL OR owner='rating' OR left(owner,7) IN ('rating.','rating_','rating-'));

-- The shared core baseline installs DBOS first. Platform's Auth engine
-- lives separately in auth_dbos. Unrecognized effect identities are not
-- admissible evidence that a carried-over job belongs to another product.
CREATE INDEX platform_rating_sdk_pending ON dbos.workflow_status (name)
  WHERE status<>'SUCCESS' AND (
    left(name,7) IN ('rating.','rating_','rating-') OR name='rating' OR
    (name='effect' AND (
      workflow_uuid !~ '^fx:[0-9]+:[0-9]+:[0-9]+:[0-9]+:[a-z][a-z0-9_]*$' OR
      left(split_part(workflow_uuid,':',6),7)='rating_' OR split_part(workflow_uuid,':',6)='rating'
    ))
  );

-- migrate:down
DROP INDEX dbos.platform_rating_sdk_pending;
DROP INDEX core.platform_rating_work_pending;
DROP INDEX core.platform_rating_delivery_pending;
