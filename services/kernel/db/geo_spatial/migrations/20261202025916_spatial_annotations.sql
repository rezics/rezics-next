-- migrate:up
CREATE SCHEMA geo_spatial;

CREATE TABLE geo_spatial.frame (
  id uuid PRIMARY KEY,
  current_version_id uuid NOT NULL,
  scope_kind text NOT NULL CHECK (scope_kind IN ('public', 'private', 'realm')),
  scope_id uuid NOT NULL,
  deleted_at timestamptz
);

CREATE TABLE geo_spatial.frame_version (
  id uuid NOT NULL REFERENCES geo_spatial.frame(id),
  version_id uuid NOT NULL,
  definition jsonb NOT NULL CHECK (jsonb_typeof(definition) = 'object'),
  PRIMARY KEY (id, version_id)
);

ALTER TABLE geo_spatial.frame
  ADD CONSTRAINT frame_current_version FOREIGN KEY (id, current_version_id)
    REFERENCES geo_spatial.frame_version(id, version_id) DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE geo_spatial.anchor (
  id uuid PRIMARY KEY,
  current_version_id uuid NOT NULL,
  frame_id uuid NOT NULL REFERENCES geo_spatial.frame(id),
  deleted_at timestamptz,
  UNIQUE (id, frame_id)
);

CREATE TABLE geo_spatial.anchor_version (
  id uuid NOT NULL,
  version_id uuid NOT NULL,
  frame_id uuid NOT NULL,
  frame_version_id uuid NOT NULL,
  selector jsonb NOT NULL CHECK (jsonb_typeof(selector) = 'object'),
  PRIMARY KEY (id, version_id),
  FOREIGN KEY (id, frame_id) REFERENCES geo_spatial.anchor(id, frame_id),
  FOREIGN KEY (frame_id, frame_version_id) REFERENCES geo_spatial.frame_version(id, version_id)
);

ALTER TABLE geo_spatial.anchor
  ADD CONSTRAINT anchor_current_version FOREIGN KEY (id, current_version_id)
    REFERENCES geo_spatial.anchor_version(id, version_id) DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE geo_spatial.binding (
  id uuid PRIMARY KEY,
  current_version_id uuid NOT NULL,
  anchor_id uuid NOT NULL,
  frame_id uuid NOT NULL,
  source_kind text NOT NULL CHECK (source_kind IN ('post', 'discussion')),
  post_id uuid NOT NULL,
  thread_id uuid NOT NULL,
  frame_slot smallint NOT NULL CHECK (frame_slot BETWEEN 1 AND 64),
  source_slot smallint NOT NULL CHECK (source_slot BETWEEN 1 AND 64),
  deleted_at timestamptz,
  UNIQUE (id, anchor_id),
  FOREIGN KEY (anchor_id, frame_id) REFERENCES geo_spatial.anchor(id, frame_id)
);

CREATE TABLE geo_spatial.binding_version (
  id uuid NOT NULL,
  version_id uuid NOT NULL,
  anchor_id uuid NOT NULL,
  anchor_version_id uuid NOT NULL,
  source_revision_id uuid NOT NULL,
  PRIMARY KEY (id, version_id),
  FOREIGN KEY (id, anchor_id) REFERENCES geo_spatial.binding(id, anchor_id),
  FOREIGN KEY (anchor_id, anchor_version_id) REFERENCES geo_spatial.anchor_version(id, version_id)
);

ALTER TABLE geo_spatial.binding
  ADD CONSTRAINT binding_current_version FOREIGN KEY (id, current_version_id)
    REFERENCES geo_spatial.binding_version(id, version_id) DEFERRABLE INITIALLY DEFERRED;

CREATE UNIQUE INDEX spatial_binding_frame_slot ON geo_spatial.binding (frame_id, frame_slot)
  WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX spatial_binding_source_slot ON geo_spatial.binding (source_kind, post_id, source_slot)
  WHERE deleted_at IS NULL;
CREATE INDEX spatial_binding_anchor ON geo_spatial.binding (anchor_id)
  WHERE deleted_at IS NULL;

-- migrate:down
ALTER TABLE geo_spatial.binding DROP CONSTRAINT binding_current_version;
ALTER TABLE geo_spatial.anchor DROP CONSTRAINT anchor_current_version;
ALTER TABLE geo_spatial.frame DROP CONSTRAINT frame_current_version;
DROP TABLE geo_spatial.binding_version, geo_spatial.binding, geo_spatial.anchor_version,
  geo_spatial.anchor, geo_spatial.frame_version, geo_spatial.frame;
DROP SCHEMA geo_spatial;
