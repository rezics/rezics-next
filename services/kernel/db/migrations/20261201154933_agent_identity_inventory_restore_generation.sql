-- migrate:up
ALTER TABLE core.agent_identity_inventory ADD COLUMN restore_generation uuid;

-- Only the original native inventory transaction can stamp the restore UUID.
CREATE FUNCTION core.stamp_agent_identity_inventory_restore() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 SELECT restore_generation INTO STRICT NEW.restore_generation
   FROM dbos.workflow_writer_fence_domain WHERE singleton FOR SHARE;
 RETURN NEW;
END; $$;
CREATE TRIGGER agent_identity_inventory_restore_generation
 BEFORE INSERT ON core.agent_identity_inventory FOR EACH ROW
 EXECUTE FUNCTION core.stamp_agent_identity_inventory_restore();

-- migrate:down
DROP TRIGGER agent_identity_inventory_restore_generation ON core.agent_identity_inventory;
DROP FUNCTION core.stamp_agent_identity_inventory_restore();
ALTER TABLE core.agent_identity_inventory DROP COLUMN restore_generation;
