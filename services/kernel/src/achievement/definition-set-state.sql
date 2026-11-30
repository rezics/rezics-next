-- unbound: exact version transition under the definition policy lock.
UPDATE achievement.definition SET state = :state WHERE key = :key AND version = :version::integer;
