-- unbound: at most 32 published definitions, plus one award point probe per definition.
SELECT d.key, d.version, d.title, d.description, d.hidden, d.profile_eligible AS "profileEligible",
  d.inbox_eligible AS "inboxEligible", d.approved_posts AS "approvedPosts",
  d.adopted_corrections AS "adoptedCorrections"
FROM achievement.definition AS d
WHERE d.state = 'published'
  AND NOT EXISTS (SELECT 1 FROM achievement.award AS a WHERE a.account_id = :account_id::uuid AND a.key = d.key)
ORDER BY d.key;
