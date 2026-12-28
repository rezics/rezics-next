SELECT c.reading_revision AS revision,
       (SELECT r.member_id FROM library.collection_reading_choice r
        WHERE r.route=:route AND r.account_id=:account_id AND r.collection_id=:collection_id
          AND r.choice='current'
          AND EXISTS (SELECT 1 FROM library.collection_member m
                      WHERE m.route=:route AND m.collection_id=:collection_id
                        AND m.member_id=r.member_id AND m.deletion_id IS NULL)
        LIMIT 1) AS "currentMemberId"
FROM library.collection c
WHERE c.route=:route AND c.curator_account_id=:account_id AND c.collection_id=:collection_id
  AND c.visibility='private' AND c.membership_kind='curated' AND c.state='active'
LIMIT 1;
