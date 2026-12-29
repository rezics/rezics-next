INSERT INTO community.realm (route, realm_id, state, visibility, discoverability, join_policy, context_id, head_revision_id, created_at, creator, votes)
VALUES (:route::integer, :id::uuid, 'active', :visibility::text, :discoverability::text, :join_policy::text, :context::nullable(uuid), :revision::uuid, :at::timestamptz, :creator::uuid, :votes::jsonb);
