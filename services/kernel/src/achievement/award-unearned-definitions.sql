-- unbound: at most 32 published definitions, plus one award point probe per definition.
SELECT d.key, d.version, d.title, d.description, d.hidden, d.profile_eligible AS "profileEligible",
  d.inbox_eligible AS "inboxEligible", d.approved_posts AS "approvedPosts",
  d.adopted_corrections AS "adoptedCorrections",
  to_char(d.starts_on, 'YYYY-MM-DD') AS "startsOn", to_char(d.ends_on, 'YYYY-MM-DD') AS "endsOn"
FROM achievement.definition AS d
WHERE d.state = 'published'
  AND daterange(d.starts_on, d.ends_on, '[]') @> (:occurred_at::timestamptz AT TIME ZONE 'UTC')::date
  AND NOT EXISTS (SELECT 1 FROM achievement.award AS a WHERE a.account_id = :account_id::uuid AND a.key = d.key)
ORDER BY d.key;
