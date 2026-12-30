(SELECT id FROM content.music_submission WHERE contributor_principal=:account::uuid ORDER BY id LIMIT 12)
UNION ALL
(SELECT id FROM content.music_submission WHERE reviewed_by=:account ORDER BY id LIMIT 12)
UNION ALL
(SELECT id FROM content.music_submission WHERE reviewer_principal=:account ORDER BY id LIMIT 12);
