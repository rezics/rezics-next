WITH args AS (SELECT $7::timestamptz AS at)
INSERT INTO templates.creation_template
  (route,id,owner_id,realm_id,source_id,source_revision,created_at,updated_at)
SELECT $1,$2,$3,$4,$5,$6,at,at FROM args;
