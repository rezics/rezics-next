-- migrate:up
CREATE OR REPLACE FUNCTION semantic.record_purge_source_gate() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
 item record;
 r integer;
 v_kind text;
 v_owner uuid;
 id uuid;
BEGIN
 IF TG_OP='INSERT' THEN item:=NEW; ELSE item:=OLD; END IF;
 r:=item.route;
 CASE
  WHEN TG_TABLE_NAME IN ('context','context_extension','context_extension_activation') THEN
   v_kind:='context'; v_owner:=item.context_id; id:=v_owner;
  WHEN TG_TABLE_NAME='zone' THEN
   v_kind:='zone'; v_owner:=item.zone_id; id:=v_owner;
  ELSE
   v_kind:='contribution'; v_owner:=item.subject_id;
   IF TG_TABLE_NAME<>'subject' THEN id:=item.candidate_id; END IF;
 END CASE;
 -- Child writes must recognize unchanged rows before taking their parent's lock.
 IF TG_OP='UPDATE' AND TG_TABLE_NAME IN ('context_extension','context_extension_activation','hidden_candidate') THEN
  IF to_jsonb(NEW)=to_jsonb(OLD) THEN RETURN NEW; END IF;
 END IF;
 IF TG_TABLE_NAME IN ('context_extension','context_extension_activation') THEN
  PERFORM 1 FROM semantic.context WHERE route=r AND context_id=v_owner FOR UPDATE;
  IF EXISTS(SELECT 1 FROM semantic.record_purge_writer WHERE route=r AND kind='context'
    AND resource_id=v_owner AND sealed_cut IS NOT NULL) THEN RAISE EXCEPTION 'record_purge_source_inventory_sealed'; END IF;
 ELSIF TG_TABLE_NAME='hidden_candidate' THEN
  PERFORM 1 FROM semantic.subject WHERE route=r AND subject_id=v_owner FOR UPDATE;
  PERFORM 1 FROM semantic.record_lifecycle WHERE route=r AND subject_id=v_owner AND candidate_id=id FOR UPDATE;
 END IF;
 IF EXISTS(SELECT 1 FROM semantic.record_purge_hold h WHERE h.route=r AND h.kind=v_kind
   AND h.owner_id=v_owner AND (id IS NULL OR h.record_id=id) AND NOT h.released LIMIT 1) THEN
  -- A receiving hold still permits the original JSON-equivalent no-op.
  IF TG_OP='UPDATE' AND to_jsonb(NEW)=to_jsonb(OLD) THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'record_purge_receiving_hold_outstanding' USING ERRCODE='55P03';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END; $$;

-- migrate:down
CREATE OR REPLACE FUNCTION semantic.record_purge_source_gate() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE r integer; v_kind text; v_owner uuid; id uuid; item jsonb;
BEGIN
 item:=CASE WHEN TG_OP='INSERT' THEN to_jsonb(NEW) ELSE to_jsonb(OLD) END;
 r:=(item->>'route')::integer;
 IF TG_TABLE_NAME IN ('context','context_extension','context_extension_activation') THEN v_kind:='context';v_owner:=(item->>'context_id')::uuid;id:=v_owner;
 ELSIF TG_TABLE_NAME='zone' THEN v_kind:='zone';v_owner:=(item->>'zone_id')::uuid;id:=v_owner;
 ELSE v_kind:='contribution';v_owner:=(item->>'subject_id')::uuid;id:=(item->>'candidate_id')::uuid;
 END IF;
 IF TG_OP='UPDATE' AND to_jsonb(NEW)=to_jsonb(OLD) THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME IN ('context_extension','context_extension_activation') THEN
  PERFORM 1 FROM semantic.context WHERE route=r AND context_id=v_owner FOR UPDATE;
  IF EXISTS(SELECT 1 FROM semantic.record_purge_writer WHERE route=r AND kind='context'
    AND resource_id=v_owner AND sealed_cut IS NOT NULL) THEN RAISE EXCEPTION 'record_purge_source_inventory_sealed'; END IF;
 ELSIF TG_TABLE_NAME='hidden_candidate' THEN
  PERFORM 1 FROM semantic.subject WHERE route=r AND subject_id=v_owner FOR UPDATE;
  PERFORM 1 FROM semantic.record_lifecycle WHERE route=r AND subject_id=v_owner AND candidate_id=id FOR UPDATE;
 END IF;
 IF EXISTS(SELECT 1 FROM semantic.record_purge_hold h WHERE h.route=r AND h.kind=v_kind
   AND h.owner_id=v_owner AND (id IS NULL OR h.record_id=id) AND NOT h.released LIMIT 1) THEN
  RAISE EXCEPTION 'record_purge_receiving_hold_outstanding' USING ERRCODE='55P03';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END; $$;
