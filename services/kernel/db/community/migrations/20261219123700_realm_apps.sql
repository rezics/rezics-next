-- migrate:up
CREATE FUNCTION community.realm_app_ids_allowed(ids uuid[]) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT CASE
    WHEN cardinality(ids) = 0 THEN true
    WHEN cardinality(ids) > 4 OR array_ndims(ids) <> 1 OR array_lower(ids, 1) <> 1 THEN false
    ELSE (SELECT count(DISTINCT id) FILTER (WHERE uuid_extract_version(id) = 4) = cardinality(ids)
          FROM unnest(ids) AS app(id))
  END;
$$;

ALTER TABLE community.realm_revision ADD COLUMN app_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL
  CONSTRAINT realm_revision_app_ids_check CHECK (community.realm_app_ids_allowed(app_ids));

-- migrate:down
-- Forward only. The ordered selection belongs to each immutable Realm revision.
