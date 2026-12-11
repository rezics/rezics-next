-- The caller holds the initialized point. Existing Page state uses the ordinary path.
WITH stamp AS NOT MATERIALIZED (
  SELECT :effective_at::timestamptz AS effective_at
),
point AS MATERIALIZED (
  SELECT p.route, p.subject_id
  FROM semantic.subject_page_publication p
  WHERE (p.route, p.subject_id) = (:route::integer, :subject_id::uuid)
    AND (p.generation, p.readiness, p.completed_position, p.change_position, p.evidence, p.witnesses)
      = (1, 'ready', 0, 0, 'missing', '[]'::jsonb)
    AND p.public_effective_at IS NULL
    AND NOT EXISTS (
      SELECT FROM semantic.subject_page_change c
      WHERE (c.route, c.subject_id) = (p.route, p.subject_id)
    )
    AND NOT EXISTS (
      SELECT FROM semantic.subject_page_component c
      WHERE (c.route, c.subject_id) = (p.route, p.subject_id)
    )
    AND NOT EXISTS (
      SELECT FROM semantic.subject_page_dependency d
      WHERE (d.route, d.subject_id) = (p.route, p.subject_id)
    )
),
entries AS MATERIALIZED (
  SELECT point.*, component.*, stamp.effective_at
  FROM point
  CROSS JOIN stamp
  CROSS JOIN jsonb_to_recordset(:components::jsonb) AS component(
    kind text, key text, shown boolean, digest text, "position" bigint, change_id text
  )
),
changes AS (
  INSERT INTO semantic.subject_page_change (
    route, subject_id, position, change_id, component_kind, component_key,
    before_state, after_state, effective_at, evidence
  )
  SELECT route, subject_id, position, change_id, kind, key,
    '{"shown":false,"digest":null}'::jsonb, jsonb_build_object('shown', shown, 'digest', digest),
    effective_at, 'known'
  FROM entries WHERE change_id IS NOT NULL
  RETURNING position
),
components AS (
  INSERT INTO semantic.subject_page_component (
    route, subject_id, component_kind, component_key, generation, shown, digest,
    effective_at, evidence, last_change_position, source_version
  )
  SELECT route, subject_id, kind, key, 1, shown, digest,
    CASE WHEN change_id IS NOT NULL THEN effective_at END,
    CASE WHEN change_id IS NOT NULL THEN 'known' ELSE 'missing' END,
    position, 1
  FROM entries
  RETURNING route, subject_id, component_kind, component_key, source_version
),
dependencies AS (
  INSERT INTO semantic.subject_page_dependency (
    route, subject_id, owner_kind, owner_route, owner_key, component_key, source_version, present, event_id
  )
  SELECT c.route, c.subject_id, owner.kind, owner.route, owner.key,
    c.component_kind || ':' || c.component_key, c.source_version, true, owner.event_id
  FROM components c
  JOIN jsonb_to_recordset(:dependencies::jsonb) AS owner(
    component_kind text, component_key text, kind text, route integer, key text, event_id text
  ) ON (c.component_kind, c.component_key) = (owner.component_kind, owner.component_key)
),
published AS (
  UPDATE semantic.subject_page_publication p
  SET change_position = tail.position, completed_position = tail.position,
    public_effective_at = stamp.effective_at, evidence = 'known', witnesses = :witnesses::jsonb
  FROM point, stamp, (SELECT max(position) AS position FROM changes) tail
  WHERE (p.route, p.subject_id) = (point.route, point.subject_id) AND tail.position IS NOT NULL
)
SELECT EXISTS (SELECT FROM point) AS applied;
