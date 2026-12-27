-- Seek whole releases. A new bookmark prepends to its set and must not shift the next page.
WITH candidates AS MATERIALIZED (
  SELECT catalogue_id, publication_revision_id, bookmarks
  FROM library.passage_bookmark_set
  WHERE route = :route::integer AND account_id = :account_id::uuid
    AND (catalogue_id, publication_revision_id) > (:after_catalogue::uuid, :after_release::uuid)
  ORDER BY catalogue_id, publication_revision_id
  LIMIT (:page_size::integer + 1)
)
SELECT catalogue_id, publication_revision_id, bookmarks, count(*) OVER () > :page_size::integer AS has_more
FROM candidates
ORDER BY catalogue_id, publication_revision_id
LIMIT :page_size::integer;
