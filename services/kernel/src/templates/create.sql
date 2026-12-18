INSERT INTO templates.creation_template
  (route,id,owner_id,realm_id,source_id,source_revision,created_at,updated_at)
VALUES (:route,:id,:owner_id,:realm_id::nullable(uuid),:source_id::nullable(uuid),:source_revision::nullable(integer),
        :at::timestamptz,:at::timestamptz);
