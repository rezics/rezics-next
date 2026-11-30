SELECT revision::text AS "bindingRevision", chapter_id AS "chapterId", creator_account_id AS "creatorAccountId",
       work_id AS "workId", programme_id AS "programmeId", catalogue_id AS "catalogueId",
       publication_revision_id AS "publicationRevisionId", occurrence_id AS "occurrenceId",
       body_language AS "bodyLanguage", thread_id AS "targetThreadId", post_id AS "targetPostId",
       body_revision_id AS "targetRevisionId", encode(body_sha256, 'hex') AS "targetSha256"
FROM content.hosted_chapter_purchase_binding
WHERE route = :route AND benefit_id = :benefit_id AND benefit_kind = :benefit_kind
  AND NOT withdrawn;
