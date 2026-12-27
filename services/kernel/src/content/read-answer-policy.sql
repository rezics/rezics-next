SELECT realm_id, purpose, visibility, security_revision::text AS security_revision,
       answer_mode, answer_revision
FROM content.publication_policy
WHERE route = :route::integer AND board_id = :board_id::uuid
LIMIT 1;
