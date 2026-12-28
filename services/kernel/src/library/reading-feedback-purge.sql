WITH keys AS MATERIALIZED (
  SELECT subject_id FROM library.reading_feedback
  WHERE route=:route AND account_id=:account_id ORDER BY subject_id LIMIT 16
)
DELETE FROM library.reading_feedback AS item USING keys
WHERE item.route=:route AND item.account_id=:account_id AND item.subject_id=keys.subject_id
RETURNING item.subject_id, item.revision, item.feedback, item.shared, item.creator_credit_id;
