-- unbound: update only an existing, active, permitted award.
WITH changed AS (
  UPDATE achievement.award a SET show_profile = input.profile, show_inbox = input.inbox
  FROM achievement.definition d, (SELECT :profile::boolean AS profile, :inbox::boolean AS inbox) input
  WHERE a.account_id = :account_id::uuid AND a.key = :key AND NOT a.revoked
    AND (d.key, d.version) = (a.key, a.version)
    AND (NOT input.profile OR (a.profile_safe AND d.profile_eligible AND NOT d.hidden))
    AND (NOT input.inbox OR (d.inbox_eligible AND NOT d.hidden))
  RETURNING a.key
)
SELECT key FROM changed LIMIT 1;
