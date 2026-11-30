-- unbound: at most the active-definition limit of unlocks attributable to this exact observation.
SELECT key, version FROM achievement.award
WHERE account_id = :account_id::uuid AND trigger_source = :source AND trigger_id = :source_id::uuid
ORDER BY key;
