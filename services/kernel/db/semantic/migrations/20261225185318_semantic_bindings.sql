-- migrate:up
-- Install Semantic hooks on their source tables after the other modules exist.

-- Indexes
CREATE UNIQUE INDEX erasure_personal_agent ON access.erasure (route, semantic.personal_agent_id(account_id));

-- Triggers
CREATE TRIGGER context_directory_owner_dirty AFTER INSERT OR DELETE OR UPDATE ON access.resource_role_grant
    FOR EACH ROW EXECUTE FUNCTION semantic.context_directory_owner_dirty();

CREATE TRIGGER discovery_book_tag_erasure AFTER INSERT OR DELETE OR UPDATE OF route, account_id ON access.erasure
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_discovery_book_tag_change();

ALTER TABLE access.erasure ENABLE ALWAYS TRIGGER discovery_book_tag_erasure;

CREATE TRIGGER discovery_book_tag_erasure_truncate AFTER TRUNCATE ON access.erasure
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.capture_discovery_book_tag_change();

ALTER TABLE access.erasure ENABLE ALWAYS TRIGGER discovery_book_tag_erasure_truncate;

CREATE TRIGGER search_agent_erasure AFTER INSERT ON access.erasure
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_search_agent_erasure();

CREATE CONSTRAINT TRIGGER semantic_resource_role_erasure AFTER INSERT OR UPDATE ON access.resource_role_grant DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_resource_role_erasure();

CREATE TRIGGER subject_access_range_change AFTER UPDATE ON access.account_discovery_population
  FOR EACH ROW WHEN ((OLD.partition_no,OLD.revision,OLD.claim_revision) IS DISTINCT FROM
    (NEW.partition_no,NEW.revision,NEW.claim_revision)) EXECUTE FUNCTION semantic.change_subject_access_range_v1();

ALTER TABLE access.account_discovery_population ENABLE ALWAYS TRIGGER subject_access_range_change;

CREATE TRIGGER subject_access_range_insert AFTER INSERT ON access.account_discovery_population
    FOR EACH ROW EXECUTE FUNCTION semantic.change_subject_access_range_v1();

ALTER TABLE access.account_discovery_population ENABLE ALWAYS TRIGGER subject_access_range_insert;

CREATE TRIGGER subject_access_range_remove AFTER DELETE ON access.account_discovery_population
    FOR EACH ROW EXECUTE FUNCTION semantic.change_subject_access_range_v1();

ALTER TABLE access.account_discovery_population ENABLE ALWAYS TRIGGER subject_access_range_remove;

CREATE TRIGGER subject_access_range_truncate AFTER TRUNCATE ON access.account_discovery_population
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.change_subject_access_range_v1();

ALTER TABLE access.account_discovery_population ENABLE ALWAYS TRIGGER subject_access_range_truncate;

CREATE TRIGGER context_directory_home_change AFTER UPDATE OF epoch, write_state ON core.partition
    FOR EACH ROW EXECUTE FUNCTION semantic.context_directory_invalidate_home();

CREATE TRIGGER identity_basis_topology AFTER INSERT OR DELETE OR UPDATE OF partition_no, epoch, node, write_state, moved_to ON core.partition
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_basis_topology();

ALTER TABLE core.partition ENABLE ALWAYS TRIGGER identity_basis_topology;

CREATE TRIGGER identity_basis_truncate BEFORE TRUNCATE ON core.partition
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.truncate_identity_basis_source();

ALTER TABLE core.partition ENABLE ALWAYS TRIGGER identity_basis_truncate;

CREATE TRIGGER identity_epoch_prearm_owner_gate BEFORE DELETE OR UPDATE ON core.partition
    FOR EACH ROW EXECUTE FUNCTION semantic.guard_identity_prearm_owner();

CREATE TRIGGER public_filter_creation_checkpoint_retained BEFORE DELETE OR UPDATE ON core.consumer_checkpoint
    FOR EACH ROW EXECUTE FUNCTION semantic.retain_public_filter_creation_checkpoint();

CREATE TRIGGER public_filter_population_owner AFTER UPDATE OF epoch, write_state ON core.partition
    FOR EACH ROW EXECUTE FUNCTION semantic.fence_public_filter_population();

CREATE TRIGGER record_purge_source_home_gate BEFORE UPDATE OF epoch, write_state, moved_to ON core.partition
    FOR EACH ROW EXECUTE FUNCTION semantic.record_purge_source_home_gate();

CREATE TRIGGER release_ordinary_link_delivery AFTER UPDATE OF epoch, "position" ON core.consumer_checkpoint FOR EACH ROW WHEN (((new.consumer = 'semantic_links'::text) AND (ROW(new.epoch, new."position") > ROW(COALESCE(old.epoch, 0), old."position")))) EXECUTE FUNCTION semantic.release_ordinary_link_delivery();

CREATE TRIGGER subject_cut_changed AFTER UPDATE ON core.partition
  FOR EACH ROW WHEN ((OLD.partition_no,OLD.epoch,OLD.write_state) IS DISTINCT FROM (NEW.partition_no,NEW.epoch,NEW.write_state) OR NEW.position<OLD.position) EXECUTE FUNCTION semantic.invalidate_subject_cut_range_v1('partition_no');

ALTER TABLE core.partition ENABLE ALWAYS TRIGGER subject_cut_changed;

CREATE TRIGGER subject_cut_changed AFTER UPDATE ON core.publication_authority_epoch FOR EACH ROW WHEN (((old.home_no IS DISTINCT FROM new.home_no) OR (old.generation IS DISTINCT FROM new.generation))) EXECUTE FUNCTION semantic.invalidate_subject_cut_range_v1('home_no');

ALTER TABLE core.publication_authority_epoch ENABLE ALWAYS TRIGGER subject_cut_changed;

CREATE TRIGGER subject_cut_changed AFTER UPDATE ON core.subject_cleanup_v1 FOR EACH ROW WHEN ((old.* IS DISTINCT FROM new.*)) EXECUTE FUNCTION semantic.invalidate_subject_cut_range_v1('home');

ALTER TABLE core.subject_cleanup_v1 ENABLE ALWAYS TRIGGER subject_cut_changed;

CREATE TRIGGER subject_cut_rows AFTER INSERT OR DELETE ON core.partition
    FOR EACH ROW EXECUTE FUNCTION semantic.invalidate_subject_cut_range_v1('partition_no');

ALTER TABLE core.partition ENABLE ALWAYS TRIGGER subject_cut_rows;

CREATE TRIGGER subject_cut_rows AFTER INSERT OR DELETE ON core.publication_authority_epoch
    FOR EACH ROW EXECUTE FUNCTION semantic.invalidate_subject_cut_range_v1('home_no');

ALTER TABLE core.publication_authority_epoch ENABLE ALWAYS TRIGGER subject_cut_rows;

CREATE TRIGGER subject_cut_rows AFTER INSERT OR DELETE ON core.subject_cleanup_v1
    FOR EACH ROW EXECUTE FUNCTION semantic.invalidate_subject_cut_range_v1('home');

ALTER TABLE core.subject_cleanup_v1 ENABLE ALWAYS TRIGGER subject_cut_rows;

CREATE TRIGGER subject_cut_truncated AFTER TRUNCATE ON core.partition
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.invalidate_subject_cut_range_v1('partition_no');

ALTER TABLE core.partition ENABLE ALWAYS TRIGGER subject_cut_truncated;

CREATE TRIGGER subject_cut_truncated AFTER TRUNCATE ON core.publication_authority_epoch
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.invalidate_subject_cut_range_v1('home_no');

ALTER TABLE core.publication_authority_epoch ENABLE ALWAYS TRIGGER subject_cut_truncated;

CREATE TRIGGER subject_cut_truncated AFTER TRUNCATE ON core.subject_cleanup_v1
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.invalidate_subject_cut_range_v1('home');

ALTER TABLE core.subject_cleanup_v1 ENABLE ALWAYS TRIGGER subject_cut_truncated;

CREATE TRIGGER catalogue_origin AFTER INSERT ON search.public_filter_coverage_preparation FOR EACH ROW WHEN (((new.partition_no = 0) AND (new.after_home = 0) AND (new.ack_protocol = 0) AND (new.subscription_protocol = 0))) EXECUTE FUNCTION semantic.capture_catalogue_origin();

ALTER TABLE search.public_filter_coverage_preparation DISABLE TRIGGER catalogue_origin;

CREATE TRIGGER generation_publication_ack_protocol_immutable BEFORE UPDATE OF ack_protocol ON search.generation_publication FOR EACH ROW WHEN ((old.ack_protocol IS DISTINCT FROM new.ack_protocol)) EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER public_filter_ack_manifest_immutable BEFORE UPDATE ON search.public_filter_ack_manifest
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER public_filter_ack_protocol_immutable BEFORE UPDATE OF ack_protocol ON search.public_filter_coverage_preparation FOR EACH ROW WHEN ((old.ack_protocol IS DISTINCT FROM new.ack_protocol)) EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER public_filter_ack_range_immutable BEFORE UPDATE ON search.public_filter_ack_range
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER public_filter_ack_retirement_immutable BEFORE UPDATE OF ack_retired ON search.public_filter_coverage_preparation FOR EACH ROW WHEN ((old.ack_retired AND (NOT new.ack_retired))) EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER subject_job_protocol BEFORE UPDATE OF subscription_protocol ON search.generation_publication FOR EACH ROW WHEN ((new.subscription_protocol <> old.subscription_protocol)) EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER subject_privacy_intake_v1 BEFORE INSERT ON search.subject_privacy_intake_v1
    FOR EACH ROW EXECUTE FUNCTION semantic.guard_subject_privacy_intake_v1();

CREATE TRIGGER subject_receiver_dirty_monotone BEFORE UPDATE ON search.subject_receiver_dirty_v1
  FOR EACH ROW WHEN ((OLD.birth,OLD.home,OLD.epoch,OLD.registration) IS DISTINCT FROM (NEW.birth,NEW.home,NEW.epoch,NEW.registration)
    OR NEW.through_position<OLD.through_position OR NEW.change_generation<OLD.change_generation)
  EXECUTE FUNCTION semantic.prevent_revision_mutation();

ALTER TABLE search.subject_receiver_dirty_v1 ENABLE ALWAYS TRIGGER subject_receiver_dirty_monotone;

CREATE TRIGGER subject_receiver_protocol BEFORE UPDATE OF subscription_protocol ON search.public_filter_coverage_preparation FOR EACH ROW WHEN ((new.subscription_protocol <> old.subscription_protocol)) EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER zone_erasure_capture AFTER INSERT OR UPDATE ON zones.zone DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_zone_erasure();

CREATE CONSTRAINT TRIGGER zone_record_purge_commit AFTER UPDATE ON zones.zone DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.resource_record_purge_commit();

CREATE TRIGGER zone_record_purge_gate BEFORE DELETE OR UPDATE ON zones.zone
    FOR EACH ROW EXECUTE FUNCTION semantic.record_purge_source_gate();

CREATE CONSTRAINT TRIGGER zone_record_purge_writer AFTER INSERT OR UPDATE ON zones.zone DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.record_purge_resource_writer();

CREATE TRIGGER zone_record_retention AFTER INSERT OR UPDATE OF state, deleted_at ON zones.zone
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_record_retention();

-- migrate:down
DO $$ BEGIN
    RAISE EXCEPTION 'The initial database baseline cannot be rolled back';
END $$;
