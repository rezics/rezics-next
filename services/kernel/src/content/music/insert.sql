INSERT INTO content.music_submission
  (id,route,owner_id,contributor_principal,recording_id,version_id,draft,created_at)
VALUES (:id::uuid,:route::integer,:owner::uuid,:principal::nullable(uuid),
  :recording::uuid,:version::uuid,:draft::jsonb,:at::text::timestamptz);
