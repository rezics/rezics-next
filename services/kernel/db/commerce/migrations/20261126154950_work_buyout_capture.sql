-- migrate:up
CREATE FUNCTION commerce.valid_work_buyout(value jsonb) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE STRICT AS $$
DECLARE work_id uuid; programme_id uuid;
BEGIN
  IF octet_length(value::text) > 1024 OR jsonb_typeof(value) <> 'object'
     OR NOT value ?& ARRAY['kind','workId','programmeId','phase','delivery']
     OR value - ARRAY['kind','workId','programmeId','phase','delivery'] <> '{}'::jsonb
     OR value->>'kind' IS DISTINCT FROM 'work-buyout-v1'
     OR COALESCE(value->>'phase', '') NOT IN ('complete','early-access')
     OR value->>'delivery' IS DISTINCT FROM 'current-and-future-eligible-releases'
     OR jsonb_typeof(value->'workId') IS DISTINCT FROM 'string'
     OR jsonb_typeof(value->'programmeId') IS DISTINCT FROM 'string'
     OR value->>'workId' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
     OR value->>'programmeId' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  THEN RETURN false; END IF;
  work_id := (value->>'workId')::uuid;
  programme_id := (value->>'programmeId')::uuid;
  RETURN get_byte(uuid_send(work_id), 10) = get_byte(uuid_send(programme_id), 10)
     AND get_byte(uuid_send(work_id), 11) = get_byte(uuid_send(programme_id), 11);
END;
$$;

CREATE FUNCTION commerce.guard_work_buyout() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.work_buyout IS DISTINCT FROM OLD.work_buyout THEN
    RAISE EXCEPTION 'Captured Work buyout is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

ALTER TABLE commerce.offer ADD COLUMN work_buyout jsonb
  CONSTRAINT offer_work_buyout_check CHECK (work_buyout IS NULL OR commerce.valid_work_buyout(work_buyout)),
  ADD CONSTRAINT offer_work_buyout_exclusive CHECK (work_buyout IS NULL OR (content_edition IS NULL AND content_post IS NULL)),
  ADD CONSTRAINT offer_work_buyout_subject CHECK (work_buyout IS NULL OR work_buyout->>'workId' = target_subject_id::text);
CREATE TRIGGER offer_work_buyout_guard BEFORE UPDATE ON commerce.offer
FOR EACH ROW EXECUTE FUNCTION commerce.guard_work_buyout();

ALTER TABLE commerce.purchase_order ADD COLUMN work_buyout jsonb
  CONSTRAINT purchase_order_work_buyout_check CHECK (work_buyout IS NULL OR commerce.valid_work_buyout(work_buyout)),
  ADD CONSTRAINT order_work_buyout_exclusive CHECK (work_buyout IS NULL OR (content_edition IS NULL AND content_post IS NULL)),
  ADD CONSTRAINT order_work_buyout_subject CHECK (work_buyout IS NULL OR work_buyout->>'workId' = target_subject_id::text);
CREATE TRIGGER order_work_buyout_guard BEFORE UPDATE ON commerce.purchase_order
FOR EACH ROW EXECUTE FUNCTION commerce.guard_work_buyout();

ALTER TABLE commerce.entitlement ADD COLUMN work_buyout jsonb
  CONSTRAINT entitlement_work_buyout_check CHECK (work_buyout IS NULL OR commerce.valid_work_buyout(work_buyout)),
  ADD CONSTRAINT entitlement_work_buyout_exclusive CHECK (work_buyout IS NULL OR (content_edition IS NULL AND content_post IS NULL)),
  ADD CONSTRAINT entitlement_work_buyout_subject CHECK (work_buyout IS NULL OR work_buyout->>'workId' = target_subject_id::text);
CREATE TRIGGER entitlement_work_buyout_guard BEFORE UPDATE ON commerce.entitlement
FOR EACH ROW EXECUTE FUNCTION commerce.guard_work_buyout();

-- Sale phase is immutable history, not part of the acquisition identity.
CREATE INDEX purchase_order_work_buyout_unresolved ON commerce.purchase_order
  (route, buyer_account_id, target_subject_id, (work_buyout->>'programmeId'), order_id)
  WHERE work_buyout IS NOT NULL AND acquisition_release IS NULL;
CREATE INDEX entitlement_work_buyout_active ON commerce.entitlement
  (route, account_id, target_subject_id, (work_buyout->>'programmeId'), entitlement_id)
  WHERE work_buyout IS NOT NULL AND revoked_at IS NULL AND revoke_reason IS NULL;

-- migrate:down
DROP INDEX commerce.entitlement_work_buyout_active;
DROP INDEX commerce.purchase_order_work_buyout_unresolved;
DROP TRIGGER entitlement_work_buyout_guard ON commerce.entitlement;
DROP TRIGGER order_work_buyout_guard ON commerce.purchase_order;
DROP TRIGGER offer_work_buyout_guard ON commerce.offer;
ALTER TABLE commerce.entitlement DROP COLUMN work_buyout;
ALTER TABLE commerce.purchase_order DROP COLUMN work_buyout;
ALTER TABLE commerce.offer DROP COLUMN work_buyout;
DROP FUNCTION commerce.guard_work_buyout();
DROP FUNCTION commerce.valid_work_buyout(jsonb);
