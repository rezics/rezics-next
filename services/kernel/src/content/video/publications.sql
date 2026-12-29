SELECT id,revision,package_id,subject_id,timeline_id,context_id,realm_id,audience,featured,starts_at,ends_at,withdrawn_at
FROM content.video_publication WHERE package_id=ANY(:packages::uuid[])
ORDER BY package_id,id DESC LIMIT 768;
