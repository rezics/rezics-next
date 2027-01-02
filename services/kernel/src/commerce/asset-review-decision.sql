UPDATE commerce.test_asset_submission
SET reviewed_at=clock_timestamp(), review_note=:reason::nullable(text)
WHERE book_id=:book AND submission_id=:submission::uuid AND stamp=:stamp
  AND NOT withdrawn AND review_queue='ready';
