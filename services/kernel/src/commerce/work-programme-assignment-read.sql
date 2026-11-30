SELECT assignment.assignment_id AS "assignmentId", assignment.revision::text AS revision
FROM commerce.work_programme_assignment AS assignment
JOIN commerce.work_programme_publisher_authority AS authority
  ON authority.route = assignment.route
  AND authority.authority_id = assignment.publisher_authority_id
  AND authority.revision = assignment.publisher_authority_revision
  AND authority.state = 'authorized'
WHERE assignment.route = :route AND assignment.work_id = :work_id AND assignment.programme_id = :programme_id
  AND assignment.catalogue_id = :catalogue_id AND assignment.publication_revision_id = :publication_revision_id
  AND assignment.occurrence_id = :occurrence_id AND assignment.body_language = :body_language
  AND assignment.target_post_id = :target_post_id AND assignment.target_revision_id = :target_revision_id
  AND assignment.target_sha256 = :target_sha256
  AND assignment.state = 'eligible';
