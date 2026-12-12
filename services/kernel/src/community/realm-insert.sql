INSERT INTO community.realm (route, realm_id, state, visibility, context_id, head_revision_id, created_at, creator, votes)
VALUES (:route::integer, :id::uuid, 'active', :visibility::text, :context::nullable(uuid), :revision::uuid, :at::timestamptz, :creator::uuid, :votes::jsonb);
