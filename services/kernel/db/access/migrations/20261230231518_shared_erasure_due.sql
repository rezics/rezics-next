-- migrate:up
-- Defaults cover both the existing permanent obligations and every future root,
-- including a tombstone whose effect has not yet been delivered.
ALTER TABLE access.erasure
  ADD COLUMN native_due timestamptz DEFAULT statement_timestamp(),
  ADD COLUMN coordinator_due timestamptz DEFAULT statement_timestamp();
CREATE INDEX erasure_native_due ON access.erasure (native_due, route, account_id) WHERE native_due IS NOT NULL;
CREATE INDEX erasure_coordinator_due ON access.erasure (coordinator_due, route, account_id) WHERE coordinator_due IS NOT NULL;
CREATE INDEX erasure_late_open_by_event ON access.erasure_late_item (participant, locator, route, account_id)
  WHERE resolved_at IS NULL;

-- The source prefix survives minimization as an immutable skeleton. Select
-- only actual live writer intents when closing a Semantic source home.
CREATE INDEX erasure_agent_identity_intent_open ON access.agent_identity_intent
  (account_id, route, direction, receipt_id) WHERE NOT minimized;

-- migrate:down
DROP INDEX access.erasure_agent_identity_intent_open;
DROP INDEX access.erasure_late_open_by_event;
DROP INDEX access.erasure_coordinator_due;
DROP INDEX access.erasure_native_due;
ALTER TABLE access.erasure DROP COLUMN coordinator_due, DROP COLUMN native_due;
