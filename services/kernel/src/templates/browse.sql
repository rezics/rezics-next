-- Keep definitions and personal answers out of the gallery projection.
WITH filters AS NOT MATERIALIZED (
  SELECT :scope::text AS scope,:viewer::nullable(uuid) AS viewer,:realm::nullable(uuid) AS realm,:manage::boolean AS manage,
    :ordering::text AS ordering,:kind::nullable(text) AS kind,:language::nullable(text) AS language,
    :subject::nullable(uuid) AS subject,:tag::nullable(text) AS tag,:owner::nullable(uuid) AS owner,
    :query::nullable(text) AS query,:kinds::text[] AS kinds
), candidate AS NOT MATERIALIZED (
  SELECT t.route,t.id,t.owner_id,t.realm_id,t.visibility,t.published,t.version,t.retired,t.latest,
         t.source_id,t.source_revision,t.updated_at,t.published_at,t.saves,t.uses,
         r.title,r.description,r.tags,r.subject_ids,r.language,r.kind,r.revision,r.format_version,
         coalesce(p.saved,false) AS saved,
         CASE WHEN f.scope='mine' OR (f.scope='realm' AND f.manage) THEN t.updated_at ELSE t.published_at END AS changed,
         CASE f.ordering WHEN 'popular' THEN t.participants+t.saves
          WHEN 'recommended' THEN 2*t.saves+t.participants+floor(extract(epoch FROM coalesce(t.published_at,t.created_at))/604800)::bigint
          ELSE 0 END AS weight
  FROM filters f CROSS JOIN templates.creation_template t
  JOIN templates.creation_template_revision r
    ON r.route=t.route AND r.template_id=t.id AND r.revision=CASE
      WHEN f.scope='mine' OR (f.scope='realm' AND f.manage) THEN t.latest ELSE t.published END
  LEFT JOIN templates.participation p ON p.route=t.route AND p.template_id=t.id AND p.account_id=f.viewer
  WHERE CASE f.scope
    WHEN 'mine' THEN t.owner_id=f.viewer AND t.realm_id IS NULL
    WHEN 'realm' THEN t.realm_id=f.realm AND (f.manage OR (t.visibility='realm' AND NOT t.retired AND t.published IS NOT NULL))
    WHEN 'saved' THEN p.saved AND NOT t.retired AND t.published IS NOT NULL
      AND (t.visibility IN ('public','realm') OR (t.owner_id=f.viewer AND t.realm_id IS NULL))
    ELSE t.realm_id IS NULL AND t.visibility='public' AND t.published IS NOT NULL AND NOT t.retired
  END
  AND (f.kind IS NULL OR r.kind=f.kind) AND (f.language IS NULL OR r.language=f.language)
  AND (f.subject IS NULL OR r.subject_ids @> ARRAY[f.subject])
  AND (f.tag IS NULL OR r.tags @> ARRAY[f.tag])
  AND (f.owner IS NULL OR t.owner_id=f.owner)
  AND (f.query IS NULL OR to_tsvector('simple', r.title || ' ' || r.description) @@ plainto_tsquery('simple',f.query)
       OR strpos(lower(r.title || ' ' || r.description || ' ' || array_to_string(r.tags,' ')),lower(f.query)) > 0)
  AND (f.scope='mine' OR (f.scope='realm' AND f.manage) OR (r.kind=ANY(f.kinds) AND r.format_version=1))
)
SELECT * FROM candidate
WHERE (coalesce(weight,0),changed,id)<(:after_weight::bigint,:after_changed::timestamptz,:after_id::uuid)
ORDER BY coalesce(weight,0) DESC,changed DESC,id DESC
LIMIT 21;
