-- The viewer and at most 64 sampled users. A fenced or moved account has no public presence.
SELECT a.account_id AS "accountId", a.handle, left(a.display_name, 256) AS "displayName",
       a.minimum_authn_epoch::text AS "minimumAuthnEpoch",
       CASE WHEN a.agent_verified THEN a.agent_subject_id END AS "verifiedSubjectId",
       pref.presence, COALESCE(pref.presence_version, 0)::text AS version
FROM unnest(:routes::integer[], :ids::uuid[]) AS wanted(route, id)
JOIN core.partition home ON home.partition_no = (wanted.route >> 4)
    AND home.write_state = 'active' AND home.moved_to IS NULL
CROSS JOIN LATERAL (
  SELECT route, account_id, handle, display_name, minimum_authn_epoch, agent_verified, agent_subject_id
  FROM access.account
  WHERE route = wanted.route AND account_id = wanted.id AND kind = 'actor'
    AND state = 'active' AND NOT authn_fenced
    AND (NOT agent_verified OR (NOT main_automated AND (main_source_position IS NOT NULL OR operator_account_id IS NULL)))
  LIMIT 1
) a
LEFT JOIN LATERAL (
  SELECT presence, presence_version
  FROM access.account_preferences
  WHERE route = a.route AND account_id = a.account_id
  LIMIT 1
) pref ON true;
