-- unbound: operator keyset in definition primary-key order.
SELECT key, version, title, description, hidden, profile_eligible AS "profileEligible",
  inbox_eligible AS "inboxEligible", approved_posts AS "approvedPosts", adopted_corrections AS "adoptedCorrections", state
FROM achievement.definition
WHERE (key, version) > (:after_key, :after_version::integer)
ORDER BY key, version LIMIT :items::integer;
