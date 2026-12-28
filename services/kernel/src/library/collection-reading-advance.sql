UPDATE library.collection c SET reading_revision=reading_revision+1
WHERE c.route=:route AND c.curator_account_id=:account_id AND c.collection_id=:collection_id
  AND c.state='active' AND c.visibility='private' AND c.membership_kind='curated'
  AND c.revision=:revision AND c.reading_revision=:reading_revision
  AND EXISTS (SELECT 1 FROM library.collection_member m
              WHERE m.route=:route AND m.collection_id=:collection_id
                AND m.member_id=:member_id AND m.deletion_id IS NULL)
RETURNING c.reading_revision AS revision;
