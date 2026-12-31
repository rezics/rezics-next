-- migrate:up
-- One clock and lease per maintenance lane. Account and catalogue keys stay at the source.
CREATE TABLE library.maintenance_schedule (
  schedule text PRIMARY KEY CHECK (octet_length(schedule) BETWEEN 1 AND 100),
  due_at timestamptz NOT NULL,
  started_at timestamptz,
  ticket uuid,
  lease_until timestamptz,
  CHECK ((ticket IS NULL) = (lease_until IS NULL)),
  CHECK (ticket IS NULL OR started_at IS NOT NULL)
);

-- A wake is a replaceable request to re-read the current native Source, never admission to that Source.
CREATE TABLE library.canonical_source_job (
  route integer NOT NULL CHECK (route = get_byte(uuid_send(account_id), 10) * 256 + get_byte(uuid_send(account_id), 11)),
  account_id uuid NOT NULL,
  collection_id uuid NOT NULL,
  pending boolean NOT NULL DEFAULT true,
  due_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  attempt uuid,
  failures integer NOT NULL DEFAULT 0 CHECK (failures BETWEEN 0 AND 8),
  PRIMARY KEY (route, account_id, collection_id),
  CHECK ((route >> 4) = ((get_byte(uuid_send(collection_id), 10) * 256 + get_byte(uuid_send(collection_id), 11)) >> 4))
);
CREATE INDEX canonical_source_job_due ON library.canonical_source_job (due_at,route,account_id,collection_id);

-- migrate:down
DROP TABLE library.canonical_source_job;
DROP TABLE library.maintenance_schedule;
