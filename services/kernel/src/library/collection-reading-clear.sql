DELETE FROM library.collection_reading_choice
WHERE route=:route AND collection_id=:collection_id AND account_id=:account_id
  AND member_id IN (:member_id::uuid, (
    SELECT member_id FROM library.collection_reading_choice
    WHERE :select_current::boolean AND route=:route AND account_id=:account_id AND collection_id=:collection_id
      AND choice='current' LIMIT 1
  ));
