INSERT INTO community.realm_revision
  (route, realm_id, revision_id, predecessor, address, title, summary, visibility, context_id, created_at, author, votes, presentation, reading_schedule, app_ids)
VALUES (:route::integer, :id::uuid, :revision::uuid, :predecessor::nullable(uuid),
        :address::nullable(text), :title::text, :summary::text, :visibility::text, :context::nullable(uuid), :at::timestamptz, :author::uuid, :votes::jsonb, :presentation::jsonb,
        :reading_schedule::nullable(text)::jsonb, :app_ids::uuid[]);
