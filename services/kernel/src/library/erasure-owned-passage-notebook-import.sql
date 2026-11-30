WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :account_id::uuid AS account_id
), keys AS MATERIALIZED (
  SELECT source_account_id, catalogue_id, publication_revision_id, source_bookmark_id
  FROM library.passage_notebook_import, input
  WHERE library.passage_notebook_import.route = input.route
    AND library.passage_notebook_import.account_id = input.account_id
  ORDER BY source_account_id, catalogue_id, publication_revision_id, source_bookmark_id LIMIT 100
)
DELETE FROM library.passage_notebook_import AS victim USING input, keys
WHERE victim.route = input.route AND victim.account_id = input.account_id
  AND victim.source_account_id = keys.source_account_id AND victim.catalogue_id = keys.catalogue_id
  AND victim.publication_revision_id = keys.publication_revision_id AND victim.source_bookmark_id = keys.source_bookmark_id
RETURNING true AS removed;
