-- migrate:up
CREATE FUNCTION content.review_discovery_gate_empty(scopes jsonb) RETURNS boolean
LANGUAGE sql STABLE STRICT AS $$
  SELECT CASE
    WHEN jsonb_array_length(scopes) <> 1 OR NOT (scopes->0 ? 'id') THEN false
    WHEN scopes->0->>'kind' = 'thread' THEN false
    WHEN scopes->0->>'kind' = 'resource' THEN NOT EXISTS (
      SELECT FROM content.review_discovery_dependency WHERE gate_key=(scopes->0->>'id')::uuid)
    ELSE NOT EXISTS (SELECT FROM content.review_discovery_dependency
      WHERE gate_kind=scopes->0->>'kind' AND gate_key=(scopes->0->>'id')::uuid)
  END
$$;

ALTER TABLE content.review_discovery_work
  ADD COLUMN announcement_pending boolean NOT NULL DEFAULT false,
  ADD COLUMN gate_empty_at_intake boolean NOT NULL DEFAULT false,
  ADD CHECK (NOT announcement_pending OR (NOT complete AND scope_no=0 AND version=1)),
  ADD CHECK (NOT gate_empty_at_intake OR announcement_pending);
CREATE INDEX review_discovery_input ON content.review_discovery_work(route,id) WHERE announcement_pending;
DROP INDEX content.review_discovery_work_pending;
CREATE INDEX review_discovery_work_pending ON content.review_discovery_work(route,id)
  WHERE NOT complete AND NOT gate_empty_at_intake;

-- migrate:down
LOCK TABLE content.review_discovery_work IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
  IF EXISTS (SELECT FROM content.review_discovery_work WHERE announcement_pending) THEN
    RAISE EXCEPTION 'Drain retained Review Discovery inputs before removing their inventory';
  END IF;
END $$;
DROP INDEX content.review_discovery_input;
DROP INDEX content.review_discovery_work_pending;
CREATE INDEX review_discovery_work_pending ON content.review_discovery_work(route,id) WHERE complete=false;
ALTER TABLE content.review_discovery_work DROP COLUMN gate_empty_at_intake, DROP COLUMN announcement_pending;
DROP FUNCTION content.review_discovery_gate_empty(jsonb);
