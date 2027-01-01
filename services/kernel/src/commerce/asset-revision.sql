SELECT previous.submission_id
FROM commerce.test_asset_submission previous
WHERE previous.book_id=:book AND previous.submission_id=:previous::uuid AND previous.owner_id=:owner::uuid
  AND NOT previous.withdrawn AND previous.review_queue='changes'
  AND NOT EXISTS (
    SELECT 1 FROM commerce.test_asset_submission revision
    WHERE revision.book_id=previous.book_id AND revision.replaces_id=previous.submission_id AND NOT revision.withdrawn
  )
FOR UPDATE OF previous;
