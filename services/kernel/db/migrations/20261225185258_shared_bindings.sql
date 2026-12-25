-- migrate:up
-- Both Core and Access must exist before installing these references.

-- Triggers
CREATE TRIGGER live_copy_partition_activation_guard BEFORE INSERT OR UPDATE ON core.partition
    FOR EACH ROW EXECUTE FUNCTION access.live_copy_partition_activation_guard();

-- Foreign keys
ALTER TABLE core.agent_identity_inventory
    ADD CONSTRAINT agent_identity_inventory_source_route_source_account_id_so_fkey
    FOREIGN KEY (source_route, source_account_id, source_direction, source_receipt_id)
    REFERENCES access.agent_identity_intent(route, account_id, direction, receipt_id);

ALTER TABLE core.history_family_coverage
    ADD CONSTRAINT history_family_coverage_account_route_account_id_fkey
    FOREIGN KEY (account_route, account_id)
    REFERENCES access.erasure(route, account_id);

ALTER TABLE core.history_family_enrollment
    ADD CONSTRAINT history_family_enrollment_account_route_account_id_fkey
    FOREIGN KEY (account_route, account_id)
    REFERENCES access.erasure(route, account_id);

ALTER TABLE core.history_family_fence
    ADD CONSTRAINT history_family_fence_account_route_account_id_fkey
    FOREIGN KEY (account_route, account_id)
    REFERENCES access.erasure(route, account_id);

ALTER TABLE core.history_locator
    ADD CONSTRAINT history_locator_account_route_proof_barrier_fkey
    FOREIGN KEY (account_route, proof_barrier)
    REFERENCES access.erasure(route, account_id);

ALTER TABLE core.history_progress
    ADD CONSTRAINT history_progress_account_route_barrier_id_fkey
    FOREIGN KEY (account_route, barrier_id)
    REFERENCES access.erasure(route, account_id);

ALTER TABLE core.history_seal
    ADD CONSTRAINT history_seal_account_route_barrier_id_fkey
    FOREIGN KEY (account_route, barrier_id)
    REFERENCES access.erasure(route, account_id);

ALTER TABLE core.preference_history_job
    ADD CONSTRAINT preference_history_job_account_route_barrier_id_fkey
    FOREIGN KEY (account_route, barrier_id)
    REFERENCES access.erasure(route, account_id);

-- migrate:down
DO $$ BEGIN
    RAISE EXCEPTION 'The initial database baseline cannot be rolled back';
END $$;
