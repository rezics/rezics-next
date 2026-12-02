-- migrate:up
CREATE TABLE library.geo_subscription (
  route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
  account_id uuid NOT NULL,
  subscription_id uuid NOT NULL,
  slot smallint NOT NULL CHECK (slot BETWEEN 1 AND 20),
  condition jsonb NOT NULL CHECK (
    jsonb_typeof(condition) = 'object'
    AND (condition->>'kind' IN ('area', 'radius')) IS TRUE
    AND octet_length(condition::text) <= 2048
  ),
  state text NOT NULL CHECK (state IN ('active', 'paused')),
  revision integer NOT NULL CHECK (revision > 0),
  created_at timestamptz NOT NULL CHECK (isfinite(created_at)),
  updated_at timestamptz NOT NULL CHECK (isfinite(updated_at)),
  enrolled_at timestamptz,
  PRIMARY KEY (route, account_id, subscription_id),
  UNIQUE (route, subscription_id),
  UNIQUE (route, account_id, slot),
  CHECK (route = get_byte(uuid_send(account_id), 10) * 256 + get_byte(uuid_send(account_id), 11)),
  CHECK (route = get_byte(uuid_send(subscription_id), 10) * 256 + get_byte(uuid_send(subscription_id), 11)),
  CHECK (
    (state = 'active' AND enrolled_at IS NOT NULL AND enrolled_at = updated_at)
    OR (state = 'paused' AND enrolled_at IS NULL)
  )
);

-- migrate:down
DROP TABLE library.geo_subscription;
