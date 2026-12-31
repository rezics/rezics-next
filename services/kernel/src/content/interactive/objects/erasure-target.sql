-- The terminal account fence stops new references. Select a single approval
-- or package home, then re-check ownership there under the same fence.
(SELECT package_version_id AS id, 'owner'::text AS kind
 FROM content.interactive_package WHERE owner_id=:account::uuid ORDER BY package_version_id LIMIT 1)
UNION ALL
(SELECT approval_id AS id, 'review'::text AS kind
 FROM content.interactive_submission WHERE author_principal_id=:account ORDER BY approval_id LIMIT 1)
UNION ALL
(SELECT approval_id AS id, 'review'::text AS kind
 FROM content.interactive_submission WHERE reviewer_id=:account ORDER BY approval_id LIMIT 1)
UNION ALL
(SELECT approval_id AS id, 'review'::text AS kind
 FROM content.interactive_decision WHERE reviewer_id=:account ORDER BY approval_id,version LIMIT 1)
LIMIT 1;
