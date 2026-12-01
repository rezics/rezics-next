-- unbound: exact first effective version by key.
SELECT version FROM achievement.definition WHERE key = :key AND state <> 'draft' ORDER BY version DESC LIMIT 1;
