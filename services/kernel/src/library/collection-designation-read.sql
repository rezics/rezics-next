SELECT revision_id AS revision, target_revision AS "targetRevision", purpose, issuer_id AS "issuerId"
FROM library.collection_designation
WHERE route = :route::integer AND target_id = :target_id::uuid AND catalogue = :catalogue::boolean
LIMIT 1;
