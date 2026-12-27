UPDATE library.canonical_source_scope SET frontier=NULL,capture_id=NULL,committed_revision=NULL
WHERE NOT detached AND route=:route::integer AND collection_id=:collection_id::uuid AND source_fence=:fence::text
  AND frontier->>'captureId'=:capture::text AND (capture_id IS NULL OR capture_id::text=:capture);
