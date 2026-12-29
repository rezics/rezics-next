SELECT id,revision,package_id,subject_id,timeline_id,context_id,realm_id,audience,featured,starts_at,ends_at,withdrawn_at
FROM content.video_publication
WHERE subject_id=:subject::uuid AND context_id=:context::uuid
 AND COALESCE(realm_id,'00000000-0000-0000-0000-000000000000'::uuid)=:realm::uuid AND withdrawn_at IS NULL
 AND (featured,id)<(:featured::boolean,:before_id::uuid);
