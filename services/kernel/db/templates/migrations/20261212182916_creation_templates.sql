-- migrate:up
CREATE SCHEMA templates;

-- Personal templates live on their author's home, Realm resources on the Realm's.
-- Drafts, the public selection and the administrative lifecycle advance independently.
CREATE TABLE templates.creation_template (
    route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
    id uuid NOT NULL,
    owner_id uuid NOT NULL,
    realm_id uuid,
    visibility text NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'public', 'realm')),
    latest integer NOT NULL DEFAULT 1 CHECK (latest > 0),
    published integer CHECK (published BETWEEN 1 AND latest),
    retired boolean NOT NULL DEFAULT false,
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    source_id uuid,
    source_revision integer CHECK (source_revision > 0),
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone NOT NULL,
    published_at timestamp(3) with time zone,
    uses bigint NOT NULL DEFAULT 0 CHECK (uses >= 0),
    saves bigint NOT NULL DEFAULT 0 CHECK (saves >= 0),
    participants bigint NOT NULL DEFAULT 0 CHECK (participants >= 0),
    PRIMARY KEY (route,id),
    CHECK ((source_id IS NULL) = (source_revision IS NULL)),
    CHECK ((published IS NULL) = (published_at IS NULL)),
    CHECK (visibility = 'private' OR (published IS NOT NULL AND (realm_id IS NULL) = (visibility = 'public')))
);
CREATE INDEX template_mine ON templates.creation_template(owner_id, updated_at DESC, id DESC)
    WHERE realm_id IS NULL;
CREATE INDEX template_realm ON templates.creation_template(realm_id, updated_at DESC, id DESC)
    WHERE realm_id IS NOT NULL;
CREATE INDEX template_public_population ON templates.creation_template(route, id)
    WHERE visibility = 'public' AND published IS NOT NULL AND NOT retired AND realm_id IS NULL;
CREATE INDEX template_public ON templates.creation_template(published_at DESC, id DESC)
    WHERE visibility = 'public' AND published IS NOT NULL AND NOT retired;
CREATE INDEX template_popular ON templates.creation_template((participants + saves) DESC, published_at DESC, id DESC)
    WHERE visibility = 'public' AND published IS NOT NULL AND NOT retired;

CREATE TABLE templates.creation_template_revision (
    route integer NOT NULL,
    template_id uuid NOT NULL,
    revision integer NOT NULL CHECK (revision > 0),
    author_id uuid NOT NULL,
    title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
    description text NOT NULL CHECK (char_length(description) <= 2000),
    tags text[] NOT NULL CHECK (cardinality(tags) <= 12),
    subject_ids uuid[] NOT NULL CHECK (cardinality(subject_ids) <= 16),
    language text NOT NULL CHECK (char_length(language) BETWEEN 2 AND 35),
    kind text NOT NULL CHECK (kind IN ('board','document')),
    format_version integer NOT NULL CHECK (format_version > 0),
    definition jsonb NOT NULL CHECK (jsonb_typeof(definition) = 'object'),
    created_at timestamp(3) with time zone NOT NULL,
    PRIMARY KEY (route,template_id,revision),
    FOREIGN KEY (route,template_id) REFERENCES templates.creation_template(route,id) ON DELETE CASCADE
);
CREATE INDEX template_subjects ON templates.creation_template_revision USING gin(subject_ids);
CREATE INDEX template_tags ON templates.creation_template_revision USING gin(tags);
CREATE INDEX template_terms ON templates.creation_template_revision USING gin(
    to_tsvector('simple', title || ' ' || description)
);
CREATE TABLE templates.participation (
    route integer NOT NULL,
    template_id uuid NOT NULL,
    account_id uuid NOT NULL,
    saved boolean NOT NULL DEFAULT false,
    used boolean NOT NULL DEFAULT false,
    PRIMARY KEY (route,template_id,account_id),
    FOREIGN KEY (route,template_id) REFERENCES templates.creation_template(route,id) ON DELETE CASCADE
);
CREATE INDEX template_saved ON templates.participation(account_id,template_id) WHERE saved;

-- migrate:down
DROP TABLE templates.participation;
DROP TABLE templates.creation_template_revision;
DROP TABLE templates.creation_template;
DROP SCHEMA templates;
