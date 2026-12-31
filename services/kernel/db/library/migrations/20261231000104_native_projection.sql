-- migrate:up
-- One point per fresh consumer receipt. The original stays in core.outbox.
CREATE TABLE library.native_projection (
  partition_no integer NOT NULL CHECK (partition_no BETWEEN 0 AND 4095),
  consumer text COLLATE "C" NOT NULL CHECK (consumer ~ '^library_[a-z0-9_]{1,55}$'),
  position bigint NOT NULL CHECK (position>0),
  event_seq integer NOT NULL CHECK (event_seq BETWEEN 0 AND 999),
  epoch integer NOT NULL CHECK (epoch>0),
  PRIMARY KEY (partition_no,consumer,position,event_seq)
);

-- Serialize one consumer per source partition. Only nonempty lanes are polled.
-- The pending count changes atomically with each coordinate insertion or removal.
CREATE TABLE library.native_projection_lane (
  partition_no integer NOT NULL CHECK (partition_no BETWEEN 0 AND 4095),
  consumer text COLLATE "C" NOT NULL CHECK (consumer ~ '^library_[a-z0-9_]{1,55}$'),
  pending bigint NOT NULL DEFAULT 1 CHECK (pending>=0),
  due_at timestamptz DEFAULT statement_timestamp(),
  attempt uuid,
  failures integer NOT NULL DEFAULT 0 CHECK (failures BETWEEN 0 AND 10),
  PRIMARY KEY (partition_no,consumer),
  CHECK ((pending=0)=(due_at IS NULL)),
  CHECK (pending>0 OR (attempt IS NULL AND failures=0))
);
CREATE INDEX native_projection_due ON library.native_projection_lane (consumer,due_at,partition_no)
  WHERE due_at IS NOT NULL;

-- migrate:down
DROP TABLE library.native_projection_lane;
DROP TABLE library.native_projection;
