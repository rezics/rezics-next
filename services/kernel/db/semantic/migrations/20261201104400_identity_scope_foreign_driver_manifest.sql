-- migrate:up
ALTER TABLE semantic.identity_scope_completion
  ADD COLUMN foreign_driver_manifest jsonb
  CHECK (foreign_driver_manifest IS NULL OR (
    jsonb_typeof(foreign_driver_manifest)='object' AND octet_length(foreign_driver_manifest::text)<=2048
    AND COALESCE(jsonb_array_length(foreign_driver_manifest->'drivers')=6,false)
  ));

-- migrate:down
ALTER TABLE semantic.identity_scope_completion DROP COLUMN foreign_driver_manifest;
