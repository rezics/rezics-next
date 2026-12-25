-- migrate:up
-- Search reads Semantic publication proofs and maintains cross-module registrations.

CREATE VIEW search.public_filter_ack_authority AS
SELECT j.partition_no,j.job,j.phase,j.fence,j.fenced_pass,j.pass,j.physical_target,j.native_incarnation AS incarnation,
  o.registration,b.bootstrap,o.observation,x.id AS execution,b.read_definition,d.release_digest,p.epoch AS owner_epoch,
  c.generation,c.root AS enrollment_root,r.coverage_generation,x.repair_settlement,
  sha256(convert_to(jsonb_build_array(j.binding,j.consumer,b.consumer,b.source_position,b.owner_epoch,
    r.consumer,r.definition,o.queried,o.covered,o.prepared_build,o.prepared_generation,x.execution,
    d.source_id,d.configuration,d.capture_digest,d.release_digest,d.dependency_keys,d.coverage_keys)::text,'UTF8')) AS identity_digest
FROM search.generation_publication j
JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.publication_job)=(j.partition_no,j.job)
  AND b.publication_execution=j.job::text AND b.publication_observation=b.queried
  AND b.snapshot_kind='prepared' AND b.state='adopted' AND b.coverage_sealed AND b.coverage_after=4096 AND b.account_after=4096
JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=(b.partition_no,b.queried)
  AND o.consumer_bootstrap='0:'||b.bootstrap::text AND o.prepared_build=o.consumer_bootstrap AND o.state='open'
JOIN search.public_filter_execution x ON (x.partition_no,x.observation,x.id)=(o.partition_no,o.observation,b.publication_execution)
JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(o.partition_no,o.registration)
  AND r.state='active' AND r.physical_target=j.physical_target
JOIN search.public_filter_target t ON (t.partition_no,t.physical_target,t.incarnation)=(r.partition_no,r.physical_target,j.native_incarnation)
JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(b.partition_no,b.read_definition)
  AND d.read_definition::text=j.binding->>'readDefinition' AND d.release_digest=j.consumer->>'meaningDigest'
JOIN semantic.public_filter_source s ON (s.partition_no,s.source_id,s.configuration)=(d.partition_no,d.source_id,d.configuration)
JOIN core.partition p ON p.partition_no=s.partition_no AND p.epoch=b.owner_epoch AND p.epoch=s.owner_epoch AND p.write_state='active'
JOIN search.public_filter_coverage_preparation c ON (c.partition_no,c.registration,c.bootstrap)=(r.partition_no,r.id,b.bootstrap)
  AND c.ack_protocol=1 AND c.population_protocol=1 AND c.after_home=4096 AND c.definition=d.read_definition
  AND c.generation=b.coverage_generation AND c.root=b.coverage_root AND c.consumer=r.consumer
WHERE j.partition_no=0 AND j.source_home=0 AND j.family='subjects' AND '["scope","catalogue-text"]'=ANY(d.coverage_keys)
  AND (j.observation IS NULL OR j.observation=o.observation)
  AND (j.bootstrap IS NULL OR (j.bootstrap,j.queried,j.execution)=(o.consumer_bootstrap,o.queried,x.id))
  AND (c.subscription_protocol=0 OR (j.subscription_protocol=1 AND b.subscription_protocol=1 AND EXISTS (
    SELECT FROM core.subject_subscription_v1 m JOIN core.subject_retention_domain shared ON shared.singleton AND NOT shared.fenced
      AND (m.registration_generation,m.restore_generation)=(shared.registration_generation,shared.restore_generation)
    JOIN core.publication_authority_epoch owner ON owner.home_no=0 AND owner.generation=m.registration_generation
    JOIN dbos.workflow_writer_fence_domain restore ON restore.singleton AND restore.restore_generation=m.restore_generation
    WHERE (m.job,m.bootstrap,m.definition,m.physical_target,m.incarnation,m.consumer,m.generation)=
      (j.job,b.bootstrap,d.read_definition,j.physical_target,j.native_incarnation,j.consumer,j.generation)
      AND shared.store_identity=core.subject_retention_store_v1()
  )));

-- Triggers
CREATE TRIGGER book_rank_erasure_ack BEFORE INSERT ON access.erasure_acknowledgement
    FOR EACH ROW EXECUTE FUNCTION search.require_book_rank_drain_for_search_ack();

ALTER TABLE access.erasure_acknowledgement ENABLE ALWAYS TRIGGER book_rank_erasure_ack;

CREATE TRIGGER book_rank_erasure_cut AFTER INSERT ON access.erasure
    FOR EACH ROW EXECUTE FUNCTION search.advance_book_rank_erasure_revision();

ALTER TABLE access.erasure ENABLE ALWAYS TRIGGER book_rank_erasure_cut;

CREATE TRIGGER book_rank_erasure_late_cut AFTER INSERT ON access.erasure_late_item
    FOR EACH ROW EXECUTE FUNCTION search.advance_book_rank_erasure_revision();

ALTER TABLE access.erasure_late_item ENABLE ALWAYS TRIGGER book_rank_erasure_late_cut;

CREATE TRIGGER public_filter_ack_population_loss AFTER DELETE ON access.account_discovery_population
    FOR EACH ROW EXECUTE FUNCTION search.mark_public_filter_repair_source_change('@ack-retention');

CREATE TRIGGER public_filter_repair_account_revision AFTER UPDATE OF revision, claim_revision ON access.account_discovery_population FOR EACH ROW WHEN (((old.revision IS DISTINCT FROM new.revision) OR (old.claim_revision IS DISTINCT FROM new.claim_revision))) EXECUTE FUNCTION search.mark_public_filter_repair_source_change('@accounts');

CREATE TRIGGER freshness_ceiling AFTER INSERT OR UPDATE OF partition_no, "position" ON core.consumer_checkpoint
    FOR EACH ROW EXECUTE FUNCTION search.maintain_freshness_home();

ALTER TABLE core.consumer_checkpoint ENABLE ALWAYS TRIGGER freshness_ceiling;

CREATE TRIGGER freshness_home_truncate AFTER TRUNCATE ON core.partition
    FOR EACH STATEMENT EXECUTE FUNCTION search.maintain_freshness_home();

ALTER TABLE core.partition ENABLE ALWAYS TRIGGER freshness_home_truncate;

CREATE TRIGGER freshness_observation_removed AFTER DELETE ON core.outbox REFERENCING OLD TABLE AS removed
    FOR EACH STATEMENT EXECUTE FUNCTION search.reset_deleted_freshness_points();

ALTER TABLE core.outbox ENABLE ALWAYS TRIGGER freshness_observation_removed;

CREATE TRIGGER freshness_observation_reset AFTER TRUNCATE ON core.outbox
    FOR EACH STATEMENT EXECUTE FUNCTION search.reset_freshness_observation();

ALTER TABLE core.outbox ENABLE ALWAYS TRIGGER freshness_observation_reset;

CREATE TRIGGER freshness_observation_timestamp AFTER UPDATE OF partition_no, "position", event_seq, recorded_at ON core.outbox
    FOR EACH STATEMENT EXECUTE FUNCTION search.reset_freshness_observation();

ALTER TABLE core.outbox ENABLE ALWAYS TRIGGER freshness_observation_timestamp;

CREATE TRIGGER freshness_position AFTER INSERT OR DELETE ON core.consumer_checkpoint
    FOR EACH ROW EXECUTE FUNCTION search.group_freshness_checkpoint();

ALTER TABLE core.consumer_checkpoint ENABLE ALWAYS TRIGGER freshness_position;

CREATE TRIGGER freshness_position AFTER INSERT OR DELETE OR UPDATE OF partition_no, "position" ON core.partition
    FOR EACH ROW EXECUTE FUNCTION search.maintain_freshness_home();

ALTER TABLE core.partition ENABLE ALWAYS TRIGGER freshness_position;

CREATE TRIGGER freshness_roster AFTER UPDATE ON core.consumer_checkpoint REFERENCING OLD TABLE AS checkpoints_before NEW TABLE AS checkpoints_after
    FOR EACH STATEMENT EXECUTE FUNCTION search.group_freshness_checkpoint_updates();

ALTER TABLE core.consumer_checkpoint ENABLE ALWAYS TRIGGER freshness_roster;

CREATE TRIGGER freshness_truncate AFTER TRUNCATE ON core.consumer_checkpoint
    FOR EACH STATEMENT EXECUTE FUNCTION search.truncate_freshness_groups();

ALTER TABLE core.consumer_checkpoint ENABLE ALWAYS TRIGGER freshness_truncate;

CREATE TRIGGER freshness_truncate AFTER TRUNCATE ON core.partition
    FOR EACH STATEMENT EXECUTE FUNCTION search.truncate_freshness_groups();

ALTER TABLE core.partition ENABLE ALWAYS TRIGGER freshness_truncate;

CREATE TRIGGER public_filter_ack_checkpoint_loss AFTER DELETE OR UPDATE OF epoch, "position", partition_no, consumer ON core.consumer_checkpoint
    FOR EACH ROW EXECUTE FUNCTION search.public_filter_ack_checkpoint_loss();

CREATE TRIGGER public_filter_repair_owner_revision AFTER UPDATE OF epoch, write_state, "position" ON core.partition FOR EACH ROW WHEN (((old.epoch IS DISTINCT FROM new.epoch) OR (old.write_state IS DISTINCT FROM new.write_state) OR (new."position" < old."position"))) EXECUTE FUNCTION search.mark_public_filter_repair_owner();

CREATE TRIGGER discovery_receiver_bootstrap AFTER INSERT OR DELETE OR UPDATE OF state, queried, owner_epoch, coverage_generation, coverage_root, coverage_sealed, account_after, coverage_after, publication_job, coverage_publication, read_definition, consumer, snapshot_kind ON semantic.public_filter_bootstrap
    FOR EACH ROW EXECUTE FUNCTION search.lock_discovery_receiver_change();

CREATE TRIGGER discovery_receiver_enrollment_retention AFTER DELETE OR UPDATE OF partition_no, bootstrap, registration_partition, registration, read_definition, owner_epoch, source_position, native_revision, native_claim_revision, complete, creation_position, native_enqueue_revision, receipt, creation_consumer ON semantic.public_filter_home_enrollment
    FOR EACH ROW EXECUTE FUNCTION search.lock_discovery_repair_retention_change();

CREATE TRIGGER discovery_receiver_terminal_step AFTER INSERT OR DELETE OR UPDATE OF ack_after, verified_root, verified_next ON semantic.public_filter_repair_step
    FOR EACH ROW EXECUTE FUNCTION search.lock_discovery_receiver_change();

CREATE TRIGGER discovery_replacement_privacy_head AFTER INSERT OR DELETE OR UPDATE OF partition_no, "position", owner_epoch, population_fenced ON semantic.public_filter_privacy_head
    FOR EACH ROW EXECUTE FUNCTION search.advance_discovery_privacy_revision();

CREATE TRIGGER discovery_replacement_privacy_pending AFTER INSERT OR DELETE OR UPDATE OF partition_no, input_key, owner_epoch, through_position, enqueue_revision, native_revision, native_claim_revision, live ON semantic.public_filter_privacy_pending
    FOR EACH ROW EXECUTE FUNCTION search.advance_discovery_privacy_revision();

CREATE TRIGGER identity_receiving_scope_pending AFTER INSERT ON semantic.identity_epoch_receiving_plan
    FOR EACH ROW EXECUTE FUNCTION search.enqueue_identity_receiving_scope();

CREATE TRIGGER public_filter_ack_enrollment_loss AFTER DELETE ON semantic.public_filter_home_enrollment
    FOR EACH ROW EXECUTE FUNCTION search.public_filter_ack_receipt_loss();

CREATE TRIGGER public_filter_ack_privacy_loss AFTER DELETE ON semantic.public_filter_privacy_head
    FOR EACH ROW EXECUTE FUNCTION search.mark_public_filter_repair_source_change('@ack-retention');

CREATE TRIGGER public_filter_repair_projection_build_revision AFTER DELETE OR UPDATE ON semantic.public_filter_projection_build
    FOR EACH ROW EXECUTE FUNCTION search.mark_public_filter_repair_source_change('@source');

CREATE TRIGGER public_filter_repair_projection_head_revision AFTER DELETE OR UPDATE ON semantic.public_filter_projection_head
    FOR EACH ROW EXECUTE FUNCTION search.mark_public_filter_repair_source_change('@source');

CREATE TRIGGER public_filter_repair_source_revision AFTER UPDATE OF "position", owner_epoch ON semantic.public_filter_privacy_head FOR EACH ROW WHEN (((old."position" IS DISTINCT FROM new."position") OR (old.owner_epoch IS DISTINCT FROM new.owner_epoch))) EXECUTE FUNCTION search.mark_public_filter_repair_source_change('@source');

CREATE TRIGGER subject_ack_stamp AFTER INSERT OR DELETE OR UPDATE ON semantic.subject_access_range_revision_v1
    FOR EACH ROW EXECUTE FUNCTION search.change_subject_ack_stamp_v1();

ALTER TABLE semantic.subject_access_range_revision_v1 ENABLE ALWAYS TRIGGER subject_ack_stamp;

CREATE TRIGGER subject_ack_stamp_truncated AFTER TRUNCATE ON semantic.subject_access_range_revision_v1
    FOR EACH STATEMENT EXECUTE FUNCTION search.change_subject_ack_stamp_v1();

ALTER TABLE semantic.subject_access_range_revision_v1 ENABLE ALWAYS TRIGGER subject_ack_stamp_truncated;

CREATE TRIGGER subject_source_format BEFORE INSERT ON semantic.public_filter_bootstrap FOR EACH ROW WHEN ((new.snapshot_kind = 'prepared'::text)) EXECUTE FUNCTION search.pin_subject_source_format_v1();

CREATE TRIGGER subject_source_page_prefix BEFORE UPDATE ON semantic.public_filter_bootstrap FOR EACH ROW WHEN ((old.subscription_protocol = 1)) EXECUTE FUNCTION search.require_subject_receiver_prefix_v1();

-- Foreign keys
ALTER TABLE search.identity_receiving_native_scope_pending
    ADD CONSTRAINT identity_receiving_native_sco_partition_no_job_id_effect_k_fkey
    FOREIGN KEY (partition_no, job_id, effect_key)
    REFERENCES semantic.identity_epoch_receiving_plan(partition_no, job_id, effect_key);

ALTER TABLE search.public_filter_ack_manifest
    ADD CONSTRAINT public_filter_ack_manifest_partition_no_bootstrap_executio_fkey
    FOREIGN KEY (partition_no, bootstrap, execution, terminal)
    REFERENCES semantic.public_filter_repair_step(partition_no, bootstrap, execution, step);

ALTER TABLE search.public_filter_pit_claim
    ADD CONSTRAINT public_filter_pit_claim_partition_no_bootstrap_fkey
    FOREIGN KEY (partition_no, bootstrap)
    REFERENCES semantic.public_filter_bootstrap(partition_no, bootstrap);

ALTER TABLE search.subject_privacy_intake_v1
    ADD CONSTRAINT subject_privacy_intake_v1_partition_no_input_key_enqueue_r_fkey
    FOREIGN KEY (partition_no, input_key, enqueue_revision)
    REFERENCES semantic.subject_privacy_fanout_v1(partition_no, input_key, enqueue_revision);

-- migrate:down
DO $$ BEGIN
    RAISE EXCEPTION 'The initial database baseline cannot be rolled back';
END $$;
