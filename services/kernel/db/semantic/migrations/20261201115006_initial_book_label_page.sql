-- migrate:up
-- Private candidate. Invoke on the one current Serializable writer connection.
CREATE FUNCTION semantic.write_initial_book_label_page(
  p_route integer, p_subject uuid, p_command uuid, p_language text,
  p_digest text, p_time timestamptz
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY INVOKER
AS $fn$
DECLARE
  point record;
  added bigint;
  version bigint;
  key_text text := 'label:' || p_language;
BEGIN
  -- Keep both publication mutations. Each fires a nextval trigger.
  INSERT INTO semantic.subject_page_publication(route, subject_id, readiness)
  VALUES (p_route, p_subject, 'ready')
  ON CONFLICT (route, subject_id) DO UPDATE SET readiness='ready'
  RETURNING generation::text, readiness, change_position::text, completed_position::text,
            public_effective_at::text, evidence, witnesses INTO STRICT point;

  IF point.generation <> '1' OR point.change_position <> '0' OR point.completed_position <> '0'
     OR point.public_effective_at IS NOT NULL OR point.evidence <> 'missing'
     OR point.readiness <> 'ready' OR point.witnesses <> '[]'::jsonb THEN
    RETURN jsonb_build_object('stage','initialized','point',to_jsonb(point));
  END IF;

  INSERT INTO semantic.subject_page_change(
    route, subject_id, position, change_id, component_kind, component_key,
    before_state, after_state, effective_at, evidence)
  VALUES (p_route, p_subject, 1, p_command::text || ':' || key_text, 'label', p_language,
          jsonb_build_object('shown',false,'digest',NULL),
          jsonb_build_object('shown',true,'digest',p_digest), p_time, 'known')
  ON CONFLICT (route, subject_id, change_id) DO NOTHING RETURNING position INTO added;
  IF NOT FOUND THEN RETURN jsonb_build_object('stage','done'); END IF;

  INSERT INTO semantic.subject_page_component(
    route,subject_id,component_kind,component_key,generation,shown,digest,effective_at,
    evidence,last_change_position,source_version)
  VALUES (p_route,p_subject,'label',p_language,1,true,p_digest,p_time,'known',1,1)
  ON CONFLICT (route,subject_id,component_kind,component_key) DO UPDATE SET
    generation=EXCLUDED.generation, shown=EXCLUDED.shown, digest=EXCLUDED.digest,
    effective_at=GREATEST(subject_page_component.effective_at,EXCLUDED.effective_at),
    evidence=CASE WHEN subject_page_component.effective_at IS NOT NULL OR EXCLUDED.effective_at IS NOT NULL
                  THEN 'known' ELSE 'missing' END,
    last_change_position=EXCLUDED.last_change_position, source_version=subject_page_component.source_version+1
  WHERE subject_page_component.last_change_position <= EXCLUDED.last_change_position
  RETURNING source_version INTO version;

  IF FOUND THEN
    -- Stock asks for every present dependency here. A negative EXISTS discharges
    -- that same question. A positive delegates actual enumeration/events to its owner.
    IF EXISTS (SELECT FROM semantic.subject_page_dependency d
               WHERE d.present AND d.route=p_route AND d.subject_id=p_subject AND d.component_key=key_text) THEN
      RETURN jsonb_build_object('stage','owners','version',version::text);
    END IF;
  END IF;

  UPDATE semantic.subject_page_publication SET generation=1, readiness='ready',
    completed_position=1, change_position=1,
    public_effective_at=GREATEST(public_effective_at,p_time),
    evidence=CASE WHEN public_effective_at IS NOT NULL OR p_time IS NOT NULL THEN 'known' ELSE 'missing' END,
    witnesses='[]'::jsonb WHERE route=p_route AND subject_id=p_subject;
  RETURN jsonb_build_object('stage','done');
END;
$fn$;

-- migrate:down
DROP FUNCTION semantic.write_initial_book_label_page(integer,uuid,uuid,text,text,timestamptz);
