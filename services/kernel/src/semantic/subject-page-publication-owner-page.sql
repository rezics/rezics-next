-- unbound: source event IDs are unique across the admitted page. Read the
-- owner change in the same serializable snapshot as the reverse upsert.
WITH installed AS (
  INSERT INTO semantic.subject_page_owner_dependency(
    route,owner_kind,owner_key,source_route,source_subject_id,component_key,
    source_version,present,event_id,effective_at,evidence)
  SELECT * FROM jsonb_to_recordset($1::jsonb) AS d(
    route integer,owner_kind text,owner_key text,source_route integer,subject_id uuid,component_key text,
    version bigint,present boolean,event_id text,effective_at timestamptz,evidence text)
  WHERE NOT $2::boolean OR NOT EXISTS (
    SELECT FROM semantic.subject_page_owner o
    WHERE (o.route,o.owner_kind,o.owner_key)=(d.route,d.owner_kind,d.owner_key)
  )
  ORDER BY route,owner_kind,owner_key,source_route,subject_id,component_key
  ON CONFLICT(route,owner_kind,owner_key,source_route,source_subject_id,component_key) DO UPDATE SET
    source_version=EXCLUDED.source_version,present=EXCLUDED.present,event_id=EXCLUDED.event_id,
    effective_at=EXCLUDED.effective_at,evidence=EXCLUDED.evidence
  WHERE subject_page_owner_dependency.source_version < EXCLUDED.source_version
  RETURNING route,owner_kind,owner_key,present,event_id
)
SELECT i.event_id,o.change_id,o.effective_at::text,o.evidence
FROM installed i LEFT JOIN semantic.subject_page_owner o
  ON i.present AND (o.route,o.owner_kind,o.owner_key)=(i.route,i.owner_kind,i.owner_key)
ORDER BY i.event_id;
