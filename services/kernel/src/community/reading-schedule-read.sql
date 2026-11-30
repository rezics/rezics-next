SELECT reading_schedule AS schedule
FROM community.realm_revision
WHERE route = :route::integer AND realm_id = :realm_id::uuid AND revision_id = :revision_id::uuid
LIMIT 1;
