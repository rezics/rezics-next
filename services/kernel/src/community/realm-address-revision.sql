INSERT INTO community.realm_revision
  (route, realm_id, revision_id, predecessor, address, title, summary, visibility, discoverability, join_policy, public_description, context_id,
   created_at, author, votes, presentation, reading_schedule, app_ids)
SELECT route, realm_id, :revision::uuid, revision_id, :address::text, title, summary, visibility, discoverability, join_policy, public_description, context_id,
       :at::timestamptz, :author::uuid, votes, presentation, reading_schedule, app_ids
FROM community.realm_revision
WHERE route = :route::integer AND realm_id = :id::uuid AND revision_id = :predecessor::uuid;
