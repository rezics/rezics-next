-- unbound: published definitions are capped by the definition policy lock.
SELECT key, version FROM achievement.definition WHERE state = 'published' ORDER BY key;
