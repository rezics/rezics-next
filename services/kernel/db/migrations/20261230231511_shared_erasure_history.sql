-- migrate:up
-- The Platform database can already have the shared baseline installed.
ALTER TABLE core.preference_history_job
    ADD COLUMN deferred_original uuid,
    ADD COLUMN verify_generation bigint,
    ADD COLUMN acknowledged_at timestamp with time zone;

ALTER TABLE core.history_family_coverage
    ADD COLUMN applicable boolean DEFAULT false NOT NULL;

ALTER TABLE core.history_locator
    DROP CONSTRAINT history_locator_roles_check,
    ADD CONSTRAINT history_locator_roles_check CHECK (roles BETWEEN 1 AND 1048575);

ALTER TABLE core.local_history_work
    DROP CONSTRAINT local_history_work_shape,
    ADD CONSTRAINT local_history_work_shape CHECK ((((receiver = 'account-copy'::text) AND (selected_original_id IS NOT NULL) AND (partition_epoch IS NOT NULL) AND (partition_epoch > 0) AND (((octet_length(locator) = 59) AND (substr(locator, 1, 2) = decode('0101'::text, 'hex'::text))) OR ((octet_length(locator) = 14) AND (substr(locator, 1, 2) = decode('0102'::text, 'hex'::text))))) OR (((receiver = 'semantic-link'::text) AND (selected_original_id IS NULL) AND (partition_epoch IS NULL) AND (octet_length(locator) = 14) AND (substr(locator, 1, 2) = decode('0102'::text, 'hex'::text))) OR ((receiver = 'library-resource'::text) AND (selected_original_id IS NOT NULL) AND (partition_epoch IS NOT NULL) AND (partition_epoch > 0) AND (((octet_length(locator) = 59) AND (substr(locator, 1, 2) = decode('0101'::text, 'hex'::text)) AND (get_byte(locator, 4) = 1) AND ((substr(locator, 22, 4) = decode('00000fa4'::text, 'hex'::text)) OR (substr(locator, 22, 4) = decode('00000fa5'::text, 'hex'::text)))) OR ((octet_length(locator) = 14) AND (substr(locator, 1, 2) = decode('0102'::text, 'hex'::text))))))));

CREATE INDEX history_job_acknowledgement ON core.preference_history_job (next_run, job_id)
    WHERE acknowledged_at IS NULL AND (phase='complete' OR
      (phase='pending' AND gap IN ('history-root-proof-unavailable','history-family-proof-unavailable','auth-copies-proof-unavailable')));

DROP INDEX core.history_registry_redrive;
CREATE INDEX history_registry_redrive ON core.preference_history_job (registry_generation, job_id)
    WHERE acknowledged_at IS NULL;

CREATE INDEX history_receipt_transaction ON core.receipt (partition_no, transaction_id);

CREATE OR REPLACE TRIGGER history_family_route_changed
    AFTER INSERT OR DELETE OR UPDATE OF partition_no, node, write_state, moved_to, epoch ON core.partition
    FOR EACH STATEMENT EXECUTE FUNCTION core.history_family_domain_changed();

-- Re-evaluate older certificates under the new routing and disposition checks.
UPDATE core.history_family_domain SET generation=generation+1 WHERE singleton;

-- migrate:down
DO $$ BEGIN
    RAISE EXCEPTION 'Erasure progress and paid original references cannot be discarded';
END $$;
