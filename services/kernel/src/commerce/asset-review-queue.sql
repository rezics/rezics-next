SELECT submission_id, stamp, proposal, accepted, received, capacity, review_queue, review_note, reviewed_at, replaces_id, created_at
FROM commerce.test_asset_submission
WHERE book_id=:book AND NOT withdrawn AND review_queue=:queue AND submission_id>:after::uuid
ORDER BY submission_id LIMIT 101;
