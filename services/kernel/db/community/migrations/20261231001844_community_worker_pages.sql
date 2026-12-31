-- migrate:up
-- One ready key per recurring task, pending Realm, scope obligation or
-- (consumer, home) lane. Domain progress remains with the native sources.
CREATE TABLE community.worker_page (
  task text NOT NULL,
  partition_no integer NOT NULL CHECK (partition_no BETWEEN 0 AND 4095),
  locator text COLLATE "C" NOT NULL,
  due_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  lease uuid,
  again boolean NOT NULL DEFAULT false CHECK (NOT again OR lease IS NOT NULL),
  attempt integer NOT NULL DEFAULT 0 CHECK (attempt BETWEEN 0 AND 9),
  member_home integer NOT NULL DEFAULT 0 CHECK (member_home BETWEEN 0 AND 4095 AND (task = 'members' OR member_home = 0)),
  recovery_home integer NOT NULL DEFAULT 0 CHECK (recovery_home BETWEEN 0 AND 4095),
  recovery_after text NOT NULL DEFAULT '',
  CHECK ((recovery_home = 0 AND recovery_after = '') OR (task = 'dependencies' AND recovery_after ~ '^[0-9a-f]{64}$')),
  PRIMARY KEY (task, partition_no, locator),
  CHECK (
    (task IN ('members','expiry','dependencies') AND partition_no = 0 AND locator = '')
    OR (task = 'effect' AND locator ~ '^community_[a-z0-9_]{1,53}$')
    OR (task = 'frontier' AND locator ~ '^[0-9a-f]{64}$')
    OR (task = 'project' AND locator ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')
  )
);

CREATE INDEX community_worker_due ON community.worker_page (due_at, task, partition_no, locator);

-- Only fresh relay receipts enter this queue. An outstanding delivery pins
-- the exact native outbox payload through its open History receipt.
CREATE TABLE community.effect_delivery (
  consumer text COLLATE "C" NOT NULL CHECK (consumer ~ '^community_[a-z0-9_]{1,53}$'),
  partition_no integer NOT NULL CHECK (partition_no BETWEEN 0 AND 4095),
  position bigint NOT NULL CHECK (position > 0),
  event_seq integer NOT NULL CHECK (event_seq BETWEEN 0 AND 999),
  PRIMARY KEY (consumer, partition_no, position, event_seq)
);

-- migrate:down
DO $$ BEGIN
  RAISE EXCEPTION 'Preserve pending Community pages and restore a compatible worker';
END $$;
