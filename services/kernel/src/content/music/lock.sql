SELECT id,owner_id,contributor_principal,recording_id,version_id,state,next_index,draft,details
FROM content.music_submission WHERE deleted_at IS NULL AND id=:id::uuid AND route=:route::integer FOR UPDATE;
