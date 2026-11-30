-- unbound: update only an existing, active, permitted award.
UPDATE achievement.award a SET show_profile = :profile, show_inbox = :inbox
FROM achievement.definition d
WHERE a.account_id = :account_id::uuid AND a.key = :key AND NOT a.revoked
  AND (d.key, d.version) = (a.key, a.version)
  AND (NOT :profile OR (a.profile_safe AND d.profile_eligible AND NOT d.hidden))
  AND (NOT :inbox OR (d.inbox_eligible AND NOT d.hidden))
RETURNING a.key;
