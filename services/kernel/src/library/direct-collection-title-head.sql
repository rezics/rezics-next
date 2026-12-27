-- An empty dirty prefix under the same publication certifies the common
-- structural floor only. Readers still close their own fresh change suffix.
SELECT h.build::text AS build, h.revision::text AS revision, h.installation,
       p.epoch::text AS publication, p.lineage, p.stamp::text AS stamp
FROM library.collection_title_index h
JOIN library.collection_title_publication p ON p.singleton AND p.epoch=h.publication
WHERE (h.route,h.collection_id)=(:route::integer,:collection_id::uuid)
  AND h.owner_account_id=:owner_id::uuid AND h.generation=:generation::uuid
  AND h.basis=:basis::text AND h.format=:format::text AND h.state='ready'
  AND NOT EXISTS (SELECT 1 FROM library.collection_title_interest i WHERE i.build=h.build AND i.dirty IS NOT NULL)
LIMIT 1;
