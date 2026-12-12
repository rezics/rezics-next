-- Filter and order the same selection we display. Never fetch a definition for the gallery.
WITH criteria AS NOT MATERIALIZED (
  SELECT $1::text AS scope,$2::uuid AS viewer,$3::uuid AS realm,$4::boolean AS managed,
         $5::uuid AS subject,$6::text AS query
), candidates AS NOT MATERIALIZED (
  SELECT p.*,r.title,r.description,r.revision,r.subject_ids,r.author_id,
         CASE WHEN f.managed THEN p.updated_at ELSE p.published_at END AS changed
  FROM criteria f CROSS JOIN atlas.publication p
  JOIN atlas.revision r
    ON (r.route,r.atlas_id,r.revision)=(p.route,p.id,CASE WHEN f.managed THEN p.latest ELSE p.published END)
  WHERE CASE f.scope
    WHEN 'mine' THEN p.realm_id IS NULL AND p.owner_id=f.viewer
    WHEN 'realm' THEN p.realm_id=f.realm AND (f.managed OR p.visibility='realm')
    ELSE p.realm_id IS NULL AND p.visibility='public'
  END
  AND (f.subject IS NULL OR r.subject_ids @> ARRAY[f.subject])
  AND (f.query IS NULL OR to_tsvector('simple',r.title || ' ' || r.description) @@ plainto_tsquery('simple',f.query)
       OR strpos(lower(r.title || ' ' || r.description),lower(f.query))>0)
)
SELECT * FROM candidates WHERE (changed,id)<($7::timestamptz,$8::uuid)
ORDER BY changed DESC,id DESC LIMIT 21;
