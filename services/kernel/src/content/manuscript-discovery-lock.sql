SELECT m.catalogue_id FROM content.manuscript m
WHERE m.route=:route::integer AND m.catalogue_id=:catalogue_id::uuid
  AND m.document_id=m.catalogue_id AND m.author_account_id=:author_id::uuid
  AND m.visibility='published' AND m.availability='available' AND NOT m.author_erased
LIMIT 1 FOR UPDATE OF m;
