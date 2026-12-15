-- The ordered installer holds the newly initialized point. No earlier component,
-- change or dependency can be shadowed. A rejected point discards the entire birth.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :subject_id::uuid AS subject_id, :effective_at::timestamptz AS at,
    :components::jsonb AS components, :dependencies::jsonb AS dependencies
), published AS (
  UPDATE semantic.subject_page_publication p
  SET initial_changes=i.components, initial_effective_at=i.at,
      change_position=jsonb_array_length(i.components), completed_position=jsonb_array_length(i.components),
      public_effective_at=i.at, evidence='known', witnesses=:witnesses::jsonb
  FROM input i
  WHERE (p.route,p.subject_id)=(i.route,i.subject_id) AND p.xmin=pg_current_xact_id()::xid
    AND (p.generation,p.readiness,p.completed_position,p.change_position,p.evidence,p.witnesses)
        =(1,'ready',0,0,'missing','[]'::jsonb)
    AND p.public_effective_at IS NULL AND p.initial_changes IS NULL
    AND NOT EXISTS (SELECT FROM semantic.subject_page_change c WHERE (c.route,c.subject_id)=(i.route,i.subject_id))
    AND NOT EXISTS (SELECT FROM semantic.subject_page_component c WHERE (c.route,c.subject_id)=(i.route,i.subject_id))
    AND NOT EXISTS (SELECT FROM semantic.subject_page_dependency d WHERE (d.route,d.subject_id)=(i.route,i.subject_id))
  RETURNING p.route,p.subject_id
), dependencies AS (
  INSERT INTO semantic.subject_page_dependency
    (route,subject_id,owner_kind,owner_route,owner_key,component_key,source_version,present,event_id)
  SELECT p.route,p.subject_id,d.kind,d.route,d.key,d.component_kind||':'||d.component_key,1,true,d.event_id
  FROM published p CROSS JOIN input i
  CROSS JOIN jsonb_to_recordset(i.dependencies) AS d(
    component_kind text,component_key text,kind text,route integer,key text,event_id text
  )
  WHERE i.components @> jsonb_build_array(jsonb_build_object('kind',d.component_kind,'key',d.component_key))
  RETURNING event_id
)
SELECT EXISTS (SELECT FROM published)
  AND (SELECT count(*) FROM dependencies)=(SELECT jsonb_array_length(i.dependencies) FROM input i) AS applied;
