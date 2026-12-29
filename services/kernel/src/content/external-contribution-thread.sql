UPDATE content.thread SET author_account_id=:account_id::uuid,security_revision=security_revision+1
WHERE route=:route::integer AND thread_id=:thread_id::uuid AND author_account_id=:publisher_id::uuid
  AND first_post_id=:post_id::uuid AND visibility='published' AND availability='available' AND kind='discussion'
RETURNING thread_id;
