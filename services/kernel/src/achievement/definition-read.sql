-- unbound: exact immutable version.
SELECT key, version, title, description, hidden, profile_eligible AS "profileEligible",
  inbox_eligible AS "inboxEligible", approved_posts AS "approvedPosts", adopted_corrections AS "adoptedCorrections", state
FROM achievement.definition WHERE key = :key AND version = :version::integer;
