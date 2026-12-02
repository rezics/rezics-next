-- migrate:up
CREATE INDEX scope_preparation_geo_owner
  ON search.scope_preparation (partition_no, prefix, (definition ->> 'owner'), expires_at, scope_id)
  WHERE definition ->> 'kind' = 'geo-page' AND state = 'ready';
CREATE INDEX scope_preparation_geo_expiry
  ON search.scope_preparation (partition_no, prefix, expires_at, scope_id)
  WHERE definition ->> 'kind' = 'geo-page';

-- migrate:down
DROP INDEX search.scope_preparation_geo_expiry;
DROP INDEX search.scope_preparation_geo_owner;
