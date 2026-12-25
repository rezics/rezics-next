-- migrate:up
CREATE SCHEMA paths;
-- A namespace and all its local names are written on one home. Root has a fixed home.
CREATE TABLE paths.namespace (
    route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
    id uuid NOT NULL,
    owner_id uuid,
    title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
    policy text NOT NULL CHECK (policy IN ('exact','folded','npm')),
    visibility text NOT NULL CHECK (visibility IN ('public','private')),
    grants jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(grants) = 'array' AND jsonb_array_length(grants) <= 16),
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    PRIMARY KEY (route,id),
    CHECK ((owner_id IS NULL) = (id = '1e0dc248-77b3-8873-a79f-281c12658b55'::uuid))
);
INSERT INTO paths.namespace (route,id,title,policy,visibility)
VALUES (10268,'1e0dc248-77b3-8873-a79f-281c12658b55','Root','folded','public');
CREATE INDEX path_owner ON paths.namespace(route,owner_id,id);

-- No target foreign key across owners. A retired spelling retains its last target and generation.
CREATE TABLE paths.binding (
    route integer NOT NULL,
    namespace_id uuid NOT NULL,
    path text COLLATE "C" NOT NULL CHECK (octet_length(path) BETWEEN 1 AND 512),
    family text NOT NULL CHECK (family IN ('subject','post','thread','realm','collection','conversation',
      'zone','zone-page','namespace','account','launcher-package','plugin')),
    target_id text NOT NULL CHECK (octet_length(target_id) BETWEEN 1 AND 256),
    zone_key text NOT NULL DEFAULT '',
    is_primary boolean NOT NULL,
    retired boolean NOT NULL DEFAULT false,
    revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
    PRIMARY KEY (route,namespace_id,path),
    FOREIGN KEY (route,namespace_id) REFERENCES paths.namespace(route,id),
    CHECK (NOT (retired AND is_primary)),
    CHECK ((family = 'zone-page') = (zone_key <> ''))
);
CREATE UNIQUE INDEX path_primary ON paths.binding(route,namespace_id,family,target_id,zone_key) WHERE is_primary;
CREATE INDEX path_names ON paths.binding(route,namespace_id,path) WHERE NOT retired;
CREATE INDEX path_target ON paths.binding(route,namespace_id,family,target_id,zone_key,is_primary DESC,path) WHERE NOT retired;

-- migrate:down
DROP SCHEMA paths CASCADE;
