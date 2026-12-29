-- Install the locator before releasing the same lock that removed the uploader.
UPDATE content.video_job SET erasure_account_id=:account::uuid
WHERE route=:route::integer AND package_id=:id::uuid AND phase='purge'
  AND (erasure_account_id IS NULL OR erasure_account_id=:account)
RETURNING package_id;
