WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :account_id::uuid AS account_id
), keys AS MATERIALIZED (
  SELECT catalogue_id, publication_revision_id
  FROM library.passage_bookmark_set, input
  WHERE passage_bookmark_set.route = input.route AND passage_bookmark_set.account_id = input.account_id
  ORDER BY catalogue_id, publication_revision_id
  LIMIT 100
)
DELETE FROM library.passage_bookmark_set AS victim USING keys, input
WHERE victim.route = input.route AND victim.account_id = input.account_id
  AND (victim.catalogue_id, victim.publication_revision_id) = (keys.catalogue_id, keys.publication_revision_id)
RETURNING true AS removed;
