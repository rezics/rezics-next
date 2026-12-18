SELECT route,id,owner_id,realm_id,visibility,latest,published,version,retired,
       source_id,source_revision,updated_at,published_at,uses,saves
FROM templates.creation_template WHERE route=:route AND id=:id FOR UPDATE;
