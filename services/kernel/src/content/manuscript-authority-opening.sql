-- Keep an unavailable opening distinguishable from a new ID before receipt lookup.
-- Only the current opening is checked here. Exact chapter membership is independent.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, catalogue_id FROM unnest(:catalogue_ids::uuid[]) AS ids(catalogue_id)
)
SELECT m.catalogue_id, m.author_account_id,
       m.visibility,
       (m.availability = 'available' AND NOT m.author_erased
        AND m.visibility IN ('draft','published')
        AND c.manuscript_id = m.document_id AND c.thread_id IS NULL
        AND r.availability = 'available'
        AND NOT EXISTS (
          SELECT 1 FROM content.erasure_fence f
          WHERE f.route = i.route AND f.account_id = m.author_account_id AND f.closed_at IS NOT NULL
        )) AS live,
       restriction.mode AS restriction
FROM input i
JOIN content.manuscript m ON m.route = i.route AND m.catalogue_id = i.catalogue_id AND m.document_id = i.catalogue_id
LEFT JOIN content.hosted_catalogue c ON c.route = i.route AND c.catalogue_id = i.catalogue_id
LEFT JOIN content.manuscript_revision r ON r.route = i.route AND r.catalogue_id = i.catalogue_id
  AND r.document_id = i.catalogue_id AND r.revision_id = m.head_revision_id
LEFT JOIN content.manuscript_revision_restriction restriction ON restriction.route = i.route
  AND restriction.revision_id = m.head_revision_id AND restriction.lifted_at IS NULL
LIMIT 100;
