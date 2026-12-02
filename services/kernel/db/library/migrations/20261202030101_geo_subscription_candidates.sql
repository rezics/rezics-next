-- migrate:up
CREATE FUNCTION library.geo_subscription_cell(condition jsonb) RETURNS integer
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
RETURN CASE WHEN condition->>'kind' = 'radius'
  THEN floor((((condition->'center')->>1)::double precision + 90) / 5)::integer * 73
       + floor((((condition->'center')->>0)::double precision + 180) / 5)::integer
  END;

CREATE INDEX geo_subscription_area_seek
  ON library.geo_subscription ((condition->>'areaSubjectId'), subscription_id)
  WHERE state='active' AND condition->>'kind'='area';

CREATE INDEX geo_subscription_radius_seek
  ON library.geo_subscription (library.geo_subscription_cell(condition), subscription_id)
  WHERE state='active' AND condition->>'kind'='radius';

-- migrate:down
DROP INDEX library.geo_subscription_radius_seek;
DROP INDEX library.geo_subscription_area_seek;
DROP FUNCTION library.geo_subscription_cell(jsonb);
