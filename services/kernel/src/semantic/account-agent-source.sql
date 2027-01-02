-- The current account and its derived agent share one native home. The
-- projection writer takes no name, type or authority from a queue or cursor.
SELECT state, authn_fenced AS fenced, kind, handle, display_name AS "displayName",
       (main_automated OR (main_source_position IS NULL AND operator_account_id IS NOT NULL)) AS automated,
       discovery_revision::text AS revision, main_source_position::text AS "mainPosition",
       main_source_slot AS "mainSlot"
FROM access.account
WHERE route = :route::integer AND account_id = :account_id::uuid
FOR SHARE;
