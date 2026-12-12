-- The parent capability must be consumed against the new opening and its own first revision.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :catalogue_id::uuid AS catalogue_id, :at::timestamptz AS at
)
SELECT m.document_id
FROM input i
JOIN content.manuscript m ON m.route = i.route AND m.catalogue_id = i.catalogue_id AND m.document_id = i.catalogue_id
JOIN content.manuscript_revision r ON r.route = i.route AND r.catalogue_id = i.catalogue_id
  AND r.document_id = i.catalogue_id AND r.revision_id = m.head_revision_id
WHERE m.author_account_id = :author_id::uuid AND m.created_at = i.at AND r.recorded_at = i.at
  AND m.visibility = 'draft' AND m.availability = 'available' AND NOT m.author_erased
  AND r.availability = 'available' AND r.recorded_transaction_id = :transaction_id::uuid
  AND m.xmin = pg_current_xact_id_if_assigned()::xid AND r.xmin = pg_current_xact_id_if_assigned()::xid
LIMIT 1;
