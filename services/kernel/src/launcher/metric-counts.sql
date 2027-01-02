-- unbound: one Global membership lookup and up to 13 stages with 32 counters each. Recheck binding.
SELECT counts.stage, sum(counts.accounts)::text AS accounts
FROM launcher.studio_member m
JOIN launcher.package p ON p.id = :package_id::text AND p.subject_id = m.subject_id AND p.publisher = m.publisher
LEFT JOIN launcher.game_metric_count counts
  ON counts.subject_id = m.subject_id AND counts.package_id = p.id AND counts.release_id = :release_id::text
 AND counts.platform = :platform::text AND counts.arch = :arch::text AND counts.day = :day::text::date
WHERE m.account_id = :account_id::uuid AND m.subject_id = :subject_id::uuid AND m.role IN ('analyst', 'producer')
GROUP BY counts.stage
LIMIT 13;
