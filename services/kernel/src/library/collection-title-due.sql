-- Rotate a scheduling ticket even if the worker dies before proving the source.
-- This reserves no reader or membership authority. Contending dispatchers lose the CAS.
WITH due AS MATERIALIZED (
  SELECT due_at, route, collection_id, build, version FROM library.collection_title_index
  WHERE due_at <= statement_timestamp()
  ORDER BY due_at, route, collection_id LIMIT 2
)
UPDATE library.collection_title_index AS h
SET due_at = :until::timestamptz, version = h.version + 1,
    publication = CASE WHEN h.state='pending' THEN coalesce(h.publication,p.epoch) ELSE h.publication END
FROM (SELECT * FROM due ORDER BY due_at, route, collection_id LIMIT 1) d
LEFT JOIN library.collection_title_publication p ON p.singleton
WHERE (h.route,h.collection_id,h.build,h.version)=(d.route,d.collection_id,d.build,d.version)
  AND clock_timestamp() < :until
RETURNING h.route, h.collection_id::text AS "collectionId", h.owner_account_id::text AS owner,
          h.build::text, h.generation::text, h.basis, h.version::text, h.state,
          h.format,h.installation,h.publication::text,p.epoch::text AS epoch,h.frontier,(SELECT count(*) FROM due)>1 AS more;
