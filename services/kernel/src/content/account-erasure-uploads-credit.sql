UPDATE content.media SET wiki_credit_erased=true
WHERE route=:route::integer AND media_id=:id::uuid AND uploader_id=:account_id::uuid
  AND wiki_adopted AND NOT wiki_credit_erased;
