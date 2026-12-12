-- migrate:up
CREATE SCHEMA atlas;

-- The home is immutable. A private or retired Atlas has no current release.
CREATE TABLE atlas.publication (
    route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
    id uuid NOT NULL,
    owner_id uuid NOT NULL,
    realm_id uuid,
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    latest integer NOT NULL DEFAULT 1 CHECK (latest > 0),
    visibility text NOT NULL DEFAULT 'private' CHECK (visibility IN ('private','realm','public')),
    retired boolean NOT NULL DEFAULT false,
    published integer CHECK (published BETWEEN 1 AND latest),
    source_id uuid,
    source_revision integer CHECK (source_revision > 0),
    updated_at timestamp(3) with time zone NOT NULL,
    published_at timestamp(3) with time zone,
    PRIMARY KEY (route,id),
    CHECK ((source_id IS NULL) = (source_revision IS NULL)),
    CHECK ((published IS NULL) = (published_at IS NULL)),
    CHECK ((published IS NULL) = (visibility = 'private')),
    CHECK (NOT retired OR published IS NULL),
    CHECK (published IS NULL OR (realm_id IS NULL) = (visibility = 'public'))
);
CREATE INDEX atlas_personal ON atlas.publication(owner_id, updated_at DESC, id DESC)
    WHERE realm_id IS NULL;
CREATE INDEX atlas_managed ON atlas.publication(realm_id, updated_at DESC, id DESC)
    WHERE realm_id IS NOT NULL;
CREATE INDEX atlas_realm ON atlas.publication(realm_id, published_at DESC, id DESC)
    WHERE visibility = 'realm';
CREATE INDEX atlas_public ON atlas.publication(published_at DESC, id DESC)
    WHERE visibility = 'public';

CREATE TABLE atlas.revision (
    route integer NOT NULL,
    atlas_id uuid NOT NULL,
    revision integer NOT NULL CHECK (revision > 0),
    author_id uuid NOT NULL,
    title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 100),
    description text NOT NULL CHECK (char_length(description) <= 2000),
    subject_ids uuid[] NOT NULL CHECK (cardinality(subject_ids) <= 16),
    definition jsonb NOT NULL CHECK (jsonb_typeof(definition) = 'object'),
    created_at timestamp(3) with time zone NOT NULL,
    PRIMARY KEY (route,atlas_id,revision),
    FOREIGN KEY (route,atlas_id) REFERENCES atlas.publication(route,id) ON DELETE CASCADE
);
CREATE INDEX atlas_subjects ON atlas.revision USING gin(subject_ids);
CREATE INDEX atlas_terms ON atlas.revision USING gin(to_tsvector('simple', title || ' ' || description));

-- A row records that this exact revision was distributed at least once.
-- The current publication still decides who can read any of these revisions.
CREATE TABLE atlas.release (
    route integer NOT NULL,
    atlas_id uuid NOT NULL,
    revision integer NOT NULL,
    released_at timestamp(3) with time zone NOT NULL,
    PRIMARY KEY (route,atlas_id,revision),
    FOREIGN KEY (route,atlas_id,revision) REFERENCES atlas.revision(route,atlas_id,revision) ON DELETE CASCADE
);

ALTER TABLE atlas.publication ADD CONSTRAINT atlas_latest_revision
    FOREIGN KEY (route,id,latest) REFERENCES atlas.revision(route,atlas_id,revision) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE atlas.publication ADD CONSTRAINT atlas_current_release
    FOREIGN KEY (route,id,published) REFERENCES atlas.release(route,atlas_id,revision);

-- migrate:down
ALTER TABLE atlas.publication DROP CONSTRAINT atlas_current_release, DROP CONSTRAINT atlas_latest_revision;
DROP TABLE atlas.release;
DROP TABLE atlas.revision;
DROP TABLE atlas.publication;
DROP SCHEMA atlas;
