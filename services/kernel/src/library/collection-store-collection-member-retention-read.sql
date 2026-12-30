SELECT member_id AS "memberId", target_family AS "targetFamily", target_id AS "targetId", subject_id AS "subjectId", note, deleted_ordinal_key AS "ordinalKey",
       added_at::text AS "addedAt", deletion_id AS "deletionId", deletion_revision AS "deletionRevision",
       deleted_at::text AS "deletedAt", library.trash_deadline(m.route,
         (SELECT curator_account_id FROM library.collection c WHERE c.route=m.route AND c.collection_id=m.collection_id),
         'library_collection_member', m.member_id, m.deletion_id)::text AS "purgeAfter"
FROM library.collection_member m
WHERE route=:route AND collection_id=:collection_id AND member_id=:member_id AND deletion_id IS NOT NULL;
