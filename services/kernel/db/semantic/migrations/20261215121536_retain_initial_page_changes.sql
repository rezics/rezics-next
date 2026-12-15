-- migrate:up
-- The first shown states share one clock. Subsequent changes remain individually indexed.
ALTER TABLE semantic.subject_page_publication
  ADD COLUMN initial_changes jsonb,
  ADD COLUMN initial_effective_at timestamptz,
  ADD CONSTRAINT subject_page_initial_clock CHECK (
    (initial_changes IS NULL) = (initial_effective_at IS NULL)
    AND (initial_changes IS NULL OR change_position >= jsonb_array_length(initial_changes))
  );

CREATE FUNCTION semantic.guard_subject_page_initial() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE valid boolean;
BEGIN
  IF TG_OP <> 'INSERT' AND OLD.initial_changes IS NOT NULL THEN
    IF TG_OP='DELETE' OR (NEW.route,NEW.subject_id,NEW.initial_changes,NEW.initial_effective_at)
      IS DISTINCT FROM (OLD.route,OLD.subject_id,OLD.initial_changes,OLD.initial_effective_at) THEN
      RAISE EXCEPTION 'Immutable initial Subject Page changes' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  IF NEW.initial_changes IS NULL THEN RETURN NEW; END IF;
  IF TG_OP='INSERT' OR OLD.xmin<>pg_current_xact_id()::xid
    OR OLD.change_position<>0 OR OLD.completed_position<>0 OR OLD.generation<>1
    OR OLD.readiness<>'ready' OR OLD.evidence<>'missing' OR OLD.witnesses<>'[]'::jsonb
    OR (OLD.route,OLD.subject_id)<>(NEW.route,NEW.subject_id)
    OR NEW.generation<>1 OR NEW.readiness<>'ready' OR NEW.evidence<>'known'
    OR NEW.initial_effective_at IS DISTINCT FROM NEW.public_effective_at
    OR jsonb_typeof(NEW.initial_changes)<>'array' OR octet_length(NEW.initial_changes::text)>4096
    OR jsonb_array_length(NEW.initial_changes) NOT BETWEEN 1 AND 8
    OR NEW.change_position<>jsonb_array_length(NEW.initial_changes)
    OR NEW.completed_position<>NEW.change_position THEN
    RAISE EXCEPTION 'Invalid initial Subject Page point' USING ERRCODE='23514';
  END IF;
  SELECT count(DISTINCT (item->>'kind',item->>'key'))=count(*)
    AND count(DISTINCT (item->>'change_id'))=count(*)
    AND NEW.witnesses=coalesce(jsonb_agg(jsonb_build_object('kind',item->>'kind','key',item->>'key')
      ORDER BY ordinal) FILTER (WHERE item->>'kind'<>'label'),'[]'::jsonb)
    AND bool_and((
      item->>'kind' IN ('label','fact','cover','relation')
      AND item->>'key' ~ '^[A-Za-z0-9._:-]{1,96}$' AND item->>'digest' ~ '^[0-9a-f]{64}$'
      AND item=jsonb_build_object('kind',item->>'kind','key',item->>'key','shown',true,
        'digest',item->>'digest','position',ordinal,
        'change_id',nullif(current_setting('semantic.erasure_native_transaction',true),'')::uuid::text
          ||':'||(item->>'kind')||':'||(item->>'key'))
    ) IS TRUE)
  INTO valid FROM jsonb_array_elements(NEW.initial_changes) WITH ORDINALITY AS items(item,ordinal);
  IF valid IS NOT TRUE THEN RAISE EXCEPTION 'Invalid initial Subject Page changes' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER subject_page_initial_guard BEFORE INSERT OR DELETE OR UPDATE OF route,subject_id,initial_changes,initial_effective_at
  ON semantic.subject_page_publication FOR EACH ROW EXECUTE FUNCTION semantic.guard_subject_page_initial();

CREATE FUNCTION semantic.subject_page_initial_changes(r integer, id uuid) RETURNS TABLE("position" bigint, change_id text, component_kind text, component_key text, digest text, effective_at timestamp with time zone)
    LANGUAGE sql STABLE STRICT ROWS 8
    AS $$
  SELECT ordinal,item->>'change_id',item->>'kind',item->>'key',item->>'digest',p.initial_effective_at
  FROM semantic.subject_page_publication p
  CROSS JOIN LATERAL jsonb_array_elements(p.initial_changes) WITH ORDINALITY AS items(item,ordinal)
  WHERE (p.route,p.subject_id)=(r,id)
$$;

-- The change table still rejects collisions between deltas. Protect the other side of the keyspace too.
CREATE FUNCTION semantic.guard_subject_page_change() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF EXISTS (SELECT FROM semantic.subject_page_initial_changes(NEW.route,NEW.subject_id) c
             WHERE c.position=NEW.position OR c.change_id=NEW.change_id) THEN
    RAISE EXCEPTION 'Conflicting initial Subject Page change' USING ERRCODE='23505';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER subject_page_change_guard BEFORE INSERT ON semantic.subject_page_change
  FOR EACH ROW EXECUTE FUNCTION semantic.guard_subject_page_change();

-- migrate:down
DROP TRIGGER subject_page_change_guard ON semantic.subject_page_change;
DROP TRIGGER subject_page_initial_guard ON semantic.subject_page_publication;
DROP FUNCTION semantic.guard_subject_page_change();
DROP FUNCTION semantic.guard_subject_page_initial();
INSERT INTO semantic.subject_page_change
  (route,subject_id,position,change_id,component_kind,component_key,before_state,after_state,effective_at,evidence)
SELECT p.route,p.subject_id,c.position,c.change_id,c.component_kind,c.component_key,
  '{"shown":false,"digest":null}'::jsonb,jsonb_build_object('shown',true,'digest',c.digest),c.effective_at,'known'
FROM semantic.subject_page_publication p CROSS JOIN LATERAL semantic.subject_page_initial_changes(p.route,p.subject_id) c
WHERE p.initial_changes IS NOT NULL;
INSERT INTO semantic.subject_page_component
  (route,subject_id,component_kind,component_key,generation,shown,digest,effective_at,evidence,last_change_position,source_version)
SELECT p.route,p.subject_id,c.component_kind,c.component_key,1,true,c.digest,c.effective_at,'known',c.position,1
FROM semantic.subject_page_publication p CROSS JOIN LATERAL semantic.subject_page_initial_changes(p.route,p.subject_id) c
WHERE p.initial_changes IS NOT NULL
ON CONFLICT (route,subject_id,component_kind,component_key) DO NOTHING;
DROP FUNCTION semantic.subject_page_initial_changes(integer,uuid);
ALTER TABLE semantic.subject_page_publication DROP COLUMN initial_changes, DROP COLUMN initial_effective_at;
