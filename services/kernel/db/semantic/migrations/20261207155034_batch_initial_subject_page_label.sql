-- migrate:up
CREATE FUNCTION semantic.record_initial_subject_page_label(
  p_route integer, p_subject uuid, p_change text, p_language text, p_digest text, p_time timestamptz
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY INVOKER
AS $$
DECLARE
  point record;
  version bigint;
BEGIN
  -- Both publication writes advance the canonical generation through their triggers.
  INSERT INTO semantic.subject_page_publication(route, subject_id, readiness)
  VALUES (p_route, p_subject, 'ready')
  ON CONFLICT (route, subject_id) DO UPDATE SET readiness = 'ready'
  RETURNING generation::text, readiness, change_position::text, completed_position::text,
            public_effective_at::text, evidence, witnesses INTO STRICT point;

  IF point.generation <> '1' OR point.readiness <> 'ready' OR point.change_position <> '0' OR point.completed_position <> '0'
     OR point.public_effective_at IS NOT NULL OR point.evidence <> 'missing' OR point.witnesses <> '[]'::jsonb THEN
    RETURN jsonb_build_object('stage', 'initialized', 'point', to_jsonb(point));
  END IF;

  INSERT INTO semantic.subject_page_change(
    route, subject_id, position, change_id, component_kind, component_key,
    before_state, after_state, effective_at, evidence
  ) VALUES (
    p_route, p_subject, 1, p_change, 'label', p_language,
    '{"shown":false,"digest":null}'::jsonb, jsonb_build_object('shown', true, 'digest', p_digest), p_time, 'known'
  ) ON CONFLICT (route, subject_id, change_id) DO NOTHING;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('stage', 'done');
  END IF;

  INSERT INTO semantic.subject_page_component AS component(
    route, subject_id, component_kind, component_key, generation, shown, digest, effective_at,
    evidence, last_change_position, source_version
  ) VALUES (p_route, p_subject, 'label', p_language, 1, true, p_digest, p_time, 'known', 1, 1)
  ON CONFLICT (route, subject_id, component_kind, component_key) DO UPDATE SET
    generation = EXCLUDED.generation, shown = EXCLUDED.shown, digest = EXCLUDED.digest,
    effective_at = GREATEST(component.effective_at, EXCLUDED.effective_at),
    evidence = CASE WHEN component.effective_at IS NOT NULL OR EXCLUDED.effective_at IS NOT NULL
      THEN 'known' ELSE 'missing' END,
    last_change_position = EXCLUDED.last_change_position, source_version = component.source_version + 1
  WHERE component.last_change_position <= EXCLUDED.last_change_position
  RETURNING source_version INTO version;

  -- The live dependency rows require the owner deltas in the current command's outbox.
  IF FOUND AND EXISTS (
    SELECT FROM semantic.subject_page_dependency
    WHERE present AND route = p_route AND subject_id = p_subject AND component_key = 'label:' || p_language
  ) THEN
    RETURN jsonb_build_object('stage', 'owners', 'version', version::text);
  END IF;

  UPDATE semantic.subject_page_publication
  SET generation = 1, readiness = 'ready', completed_position = 1, change_position = 1,
      public_effective_at = GREATEST(public_effective_at, p_time),
      evidence = CASE WHEN public_effective_at IS NOT NULL OR p_time IS NOT NULL THEN 'known' ELSE 'missing' END,
      witnesses = '[]'::jsonb
  WHERE route = p_route AND subject_id = p_subject;
  RETURN jsonb_build_object('stage', 'done');
END;
$$;

-- migrate:down
DROP FUNCTION semantic.record_initial_subject_page_label(integer, uuid, text, text, text, timestamptz);
