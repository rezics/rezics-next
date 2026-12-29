UPDATE content.post SET author_account_id=:account_id::uuid,security_revision=security_revision+1
WHERE route=:route::integer AND post_id=:post_id::uuid AND author_account_id=:publisher_id::uuid
  AND head_revision_id=:revision_id::uuid AND NOT author_erased AND visibility='published' AND availability='available'
RETURNING post_id;
