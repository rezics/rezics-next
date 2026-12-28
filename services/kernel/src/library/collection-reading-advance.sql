UPDATE library.collection c SET reading_revision=reading_revision+1
WHERE c.route=:route AND c.curator_account_id=:account_id AND c.collection_id=:collection_id
  AND c.state='active' AND c.visibility='private' AND c.membership_kind='curated'
  AND c.revision=:revision AND c.reading_revision=:reading_revision
  AND EXISTS (SELECT 1 FROM library.collection_member m
              WHERE m.route=:route AND m.collection_id=:collection_id
                AND m.member_id=:member_id AND m.deletion_id IS NULL)
  AND (:continue_at::nullable(uuid) IS NULL OR (
    EXISTS (SELECT 1 FROM library.collection_reading_choice r
            WHERE r.route=c.route AND r.collection_id=c.collection_id AND r.account_id=c.curator_account_id
              AND r.member_id=:member_id AND r.choice='current')
    AND EXISTS (SELECT 1 FROM library.collection_member m
                WHERE m.route=c.route AND m.collection_id=c.collection_id
                  AND m.member_id=:continue_at::nullable(uuid) AND m.deletion_id IS NULL)
    AND NOT EXISTS (SELECT 1 FROM library.collection_reading_choice r
                    WHERE r.route=c.route AND r.collection_id=c.collection_id AND r.account_id=c.curator_account_id
                      AND r.member_id=:continue_at::nullable(uuid))
  ))
RETURNING c.reading_revision AS revision;
