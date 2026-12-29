INSERT INTO content.video_publication(id,package_id,subject_id,timeline_id,context_id,realm_id,audience,featured,starts_at,ends_at)
VALUES (:id::uuid,:package::uuid,:subject::uuid,:timeline::uuid,:context::uuid,:realm::nullable(uuid),
        :audience::text,:featured::boolean,:starts::text::timestamptz,:ends::nullable(text)::timestamptz);
