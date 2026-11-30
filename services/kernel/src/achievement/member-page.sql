-- unbound: two bounded branches, each ordered by the account/key or active-definition index.
WITH earned AS (
  SELECT key, version, earned_at, profile_safe, revoked, show_profile, show_inbox
  FROM achievement.award WHERE account_id = :account_id::uuid AND key > :after_key
  ORDER BY key LIMIT :items::integer
), progress AS (
  SELECT d.key, d.version, NULL::timestamptz AS earned_at, false AS profile_safe, false AS revoked,
    false AS show_profile, false AS show_inbox
  FROM achievement.definition d
  WHERE d.state = 'published' AND NOT d.hidden AND d.key > :after_key AND NOT EXISTS (
    SELECT 1 FROM achievement.award a WHERE a.account_id = :account_id::uuid AND a.key = d.key
  )
  ORDER BY d.key LIMIT :items::integer
), page AS (
  SELECT * FROM earned UNION ALL SELECT * FROM progress ORDER BY key LIMIT :items::integer
)
SELECT d.key, d.version, d.title, d.description, d.hidden, d.profile_eligible AS "profileEligible",
  d.inbox_eligible AS "inboxEligible", d.approved_posts AS "approvedPosts", d.adopted_corrections AS "adoptedCorrections",
  to_char(page.earned_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "earnedAt",
  page.profile_safe AS "profileSafe", page.revoked, page.show_profile AS profile, page.show_inbox AS inbox
FROM page JOIN achievement.definition d USING (key, version)
ORDER BY d.key;
