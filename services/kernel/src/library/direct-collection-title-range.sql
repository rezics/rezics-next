-- One recursive step consumes one raw support. Seeking the next title only
-- after the current fibre ends avoids a page of supports per title. Step zero
-- is always returned, even at EOF. It is the exact locator or a null seed.
WITH RECURSIVE walk AS (
  SELECT 0 AS step,k.name_key,k.input_proof,k.terminal,r.stored_subject_id,r.driver,r.fact_id
  FROM library.collection_title_index h
  JOIN library.collection_title_publication p ON p.singleton AND p.epoch=h.publication
  LEFT JOIN library.collection_title_key k
    ON (k.route,k.collection_id,k.build,k.terminal)=(h.route,h.collection_id,h.build,:terminal::nullable(uuid))
  LEFT JOIN library.canonical_source_reference r
    ON (r.route,r.collection_id,r.generation,r.canonical_subject_id,r.stored_subject_id,r.driver,r.fact_id)
      =(h.route,h.collection_id,h.generation,k.terminal,:original::nullable(uuid),0::smallint,:occurrence::nullable(uuid))
  WHERE (h.route,h.collection_id)=(:route::integer,:collection_id::uuid)
    AND h.owner_account_id=:owner_id::uuid AND h.generation=:generation::uuid
    AND h.basis=:basis::text AND h.format=:format::text AND h.state='ready'
    AND h.build=:build::uuid AND h.revision=:revision::text::bigint
    AND h.installation=:installation::text AND h.publication=:publication::uuid
    AND p.lineage=:lineage::text AND p.stamp>=:stamp::text::bigint
    AND NOT EXISTS (SELECT 1 FROM library.collection_title_interest i WHERE i.build=h.build AND i.dirty IS NOT NULL)
    AND (:terminal::nullable(uuid) IS NULL OR r.fact_id IS NOT NULL)
  UNION ALL
  SELECT w.step+1,coalesce(t.name_key,w.name_key),
         CASE WHEN t.terminal IS NULL THEN w.input_proof ELSE t.input_proof END,coalesce(t.terminal,w.terminal),
         coalesce(m.stored_subject_id,f.stored_subject_id),coalesce(m.driver,f.driver),coalesce(m.fact_id,f.fact_id)
  FROM walk w
  LEFT JOIN LATERAL (
    SELECT stored_subject_id,driver,fact_id FROM library.canonical_source_reference
    WHERE (route,collection_id,generation,canonical_subject_id)
      =(:route::integer,:collection_id::uuid,:generation::uuid,w.terminal)
      AND (stored_subject_id,driver,fact_id)>(w.stored_subject_id,w.driver,w.fact_id)
    ORDER BY stored_subject_id,driver,fact_id LIMIT 1
  ) m ON true
  LEFT JOIN LATERAL (
    SELECT name_key,input_proof,terminal FROM library.collection_title_key
    WHERE m.fact_id IS NULL AND (route,collection_id,build)=(:route::integer,:collection_id::uuid,:build::uuid)
      AND (name_key,terminal)>(coalesce(w.name_key,''::bytea),coalesce(w.terminal,:collection_id::uuid))
    ORDER BY name_key,terminal LIMIT 1
  ) t ON true
  LEFT JOIN LATERAL (
    SELECT stored_subject_id,driver,fact_id FROM library.canonical_source_reference
    WHERE (route,collection_id,generation,canonical_subject_id)
      =(:route::integer,:collection_id::uuid,:generation::uuid,t.terminal)
    ORDER BY stored_subject_id,driver,fact_id LIMIT 1
  ) f ON true
  WHERE w.step<:following::integer AND (m.fact_id IS NOT NULL OR t.terminal IS NOT NULL)
)
SELECT w.step,w.name_key AS key,w.input_proof AS proof,w.terminal::text AS terminal,w.stored_subject_id::text AS original,
       w.driver,w.fact_id::text AS occurrence,live.subject_id::text AS member
FROM walk w LEFT JOIN LATERAL (
  SELECT subject_id FROM library.collection_member
  WHERE (route,collection_id,member_id)=(:route::integer,:collection_id::uuid,w.fact_id)
    AND deletion_id IS NULL LIMIT 1
) live ON true
ORDER BY w.step;
