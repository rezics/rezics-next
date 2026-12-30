INSERT INTO content.video_submission(id,route,owner_id,contributor_principal,subject_id,timeline_id,draft,created_at,updated_at,expires_at)
VALUES (:id::uuid,:route::integer,:owner::uuid,:principal::nullable(uuid),:subject::nullable(uuid),:timeline::uuid,:draft::jsonb,
        :at::text::timestamptz,:at::text::timestamptz,:expires::text::timestamptz);
