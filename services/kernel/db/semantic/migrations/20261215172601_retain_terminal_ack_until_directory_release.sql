-- migrate:up
-- A Source can commit its exact ACK after transport has consumed the page.
-- Keep the same bounded keyset until its directory release is also durable.
DROP INDEX semantic.identity_terminal_closure_pending;
CREATE INDEX identity_terminal_closure_pending ON semantic.identity_epoch_mapping(route,original)
 WHERE closure_state IN ('exporting','installed') OR (closure_state='active' AND closure_source_reservation IS NOT NULL);

-- migrate:down
LOCK TABLE semantic.identity_epoch_mapping IN SHARE ROW EXCLUSIVE MODE;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM semantic.identity_epoch_mapping
             WHERE closure_state='active' AND closure_source_reservation IS NOT NULL) THEN
    RAISE EXCEPTION 'Complete pending terminal directory releases before narrowing the recovery index';
  END IF;
END; $$;
DROP INDEX semantic.identity_terminal_closure_pending;
CREATE INDEX identity_terminal_closure_pending ON semantic.identity_epoch_mapping(route,original)
 WHERE closure_state IN ('exporting','installed');
