--
-- PostgreSQL database dump
--



SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: templates; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA templates;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: creation_template; Type: TABLE; Schema: templates; Owner: -
--

CREATE TABLE templates.creation_template (
    route integer NOT NULL,
    id uuid NOT NULL,
    owner_id uuid NOT NULL,
    realm_id uuid,
    visibility text DEFAULT 'private'::text NOT NULL,
    latest integer DEFAULT 1 NOT NULL,
    published integer,
    retired boolean DEFAULT false NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    source_id uuid,
    source_revision integer,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone NOT NULL,
    published_at timestamp(3) with time zone,
    uses bigint DEFAULT 0 NOT NULL,
    saves bigint DEFAULT 0 NOT NULL,
    participants bigint DEFAULT 0 NOT NULL,
    CONSTRAINT creation_template_check CHECK (((published >= 1) AND (published <= latest))),
    CONSTRAINT creation_template_check1 CHECK (((source_id IS NULL) = (source_revision IS NULL))),
    CONSTRAINT creation_template_check2 CHECK (((published IS NULL) = (published_at IS NULL))),
    CONSTRAINT creation_template_check3 CHECK (((visibility = 'private'::text) OR ((published IS NOT NULL) AND ((realm_id IS NULL) = (visibility = 'public'::text))))),
    CONSTRAINT creation_template_latest_check CHECK ((latest > 0)),
    CONSTRAINT creation_template_participants_check CHECK ((participants >= 0)),
    CONSTRAINT creation_template_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT creation_template_saves_check CHECK ((saves >= 0)),
    CONSTRAINT creation_template_source_revision_check CHECK ((source_revision > 0)),
    CONSTRAINT creation_template_uses_check CHECK ((uses >= 0)),
    CONSTRAINT creation_template_version_check CHECK ((version > 0)),
    CONSTRAINT creation_template_visibility_check CHECK ((visibility = ANY (ARRAY['private'::text, 'public'::text, 'realm'::text])))
);


--
-- Name: creation_template_revision; Type: TABLE; Schema: templates; Owner: -
--

CREATE TABLE templates.creation_template_revision (
    route integer NOT NULL,
    template_id uuid NOT NULL,
    revision integer NOT NULL,
    author_id uuid NOT NULL,
    title text NOT NULL,
    description text NOT NULL,
    tags text[] NOT NULL,
    subject_ids uuid[] NOT NULL,
    language text NOT NULL,
    kind text NOT NULL,
    format_version integer NOT NULL,
    definition jsonb NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    CONSTRAINT creation_template_revision_definition_check CHECK ((jsonb_typeof(definition) = 'object'::text)),
    CONSTRAINT creation_template_revision_description_check CHECK ((char_length(description) <= 2000)),
    CONSTRAINT creation_template_revision_format_version_check CHECK ((format_version > 0)),
    CONSTRAINT creation_template_revision_kind_check CHECK ((kind = ANY (ARRAY['board'::text, 'document'::text]))),
    CONSTRAINT creation_template_revision_language_check CHECK (((char_length(language) >= 2) AND (char_length(language) <= 35))),
    CONSTRAINT creation_template_revision_revision_check CHECK ((revision > 0)),
    CONSTRAINT creation_template_revision_subject_ids_check CHECK ((cardinality(subject_ids) <= 16)),
    CONSTRAINT creation_template_revision_tags_check CHECK ((cardinality(tags) <= 12)),
    CONSTRAINT creation_template_revision_title_check CHECK (((char_length(title) >= 1) AND (char_length(title) <= 120)))
);


--
-- Name: participation; Type: TABLE; Schema: templates; Owner: -
--

CREATE TABLE templates.participation (
    route integer NOT NULL,
    template_id uuid NOT NULL,
    account_id uuid NOT NULL,
    saved boolean DEFAULT false NOT NULL,
    used boolean DEFAULT false NOT NULL
);


--
-- Name: creation_template creation_template_pkey; Type: CONSTRAINT; Schema: templates; Owner: -
--

ALTER TABLE ONLY templates.creation_template
    ADD CONSTRAINT creation_template_pkey PRIMARY KEY (route, id);


--
-- Name: creation_template_revision creation_template_revision_pkey; Type: CONSTRAINT; Schema: templates; Owner: -
--

ALTER TABLE ONLY templates.creation_template_revision
    ADD CONSTRAINT creation_template_revision_pkey PRIMARY KEY (route, template_id, revision);


--
-- Name: participation participation_pkey; Type: CONSTRAINT; Schema: templates; Owner: -
--

ALTER TABLE ONLY templates.participation
    ADD CONSTRAINT participation_pkey PRIMARY KEY (route, template_id, account_id);


--
-- Name: template_mine; Type: INDEX; Schema: templates; Owner: -
--

CREATE INDEX template_mine ON templates.creation_template USING btree (owner_id, updated_at DESC, id DESC) WHERE (realm_id IS NULL);


--
-- Name: template_popular; Type: INDEX; Schema: templates; Owner: -
--

CREATE INDEX template_popular ON templates.creation_template USING btree (((participants + saves)) DESC, published_at DESC, id DESC) WHERE ((visibility = 'public'::text) AND (published IS NOT NULL) AND (NOT retired));


--
-- Name: template_public; Type: INDEX; Schema: templates; Owner: -
--

CREATE INDEX template_public ON templates.creation_template USING btree (published_at DESC, id DESC) WHERE ((visibility = 'public'::text) AND (published IS NOT NULL) AND (NOT retired));


--
-- Name: template_public_population; Type: INDEX; Schema: templates; Owner: -
--

CREATE INDEX template_public_population ON templates.creation_template USING btree (route, id) WHERE ((visibility = 'public'::text) AND (published IS NOT NULL) AND (NOT retired) AND (realm_id IS NULL));


--
-- Name: template_realm; Type: INDEX; Schema: templates; Owner: -
--

CREATE INDEX template_realm ON templates.creation_template USING btree (realm_id, updated_at DESC, id DESC) WHERE (realm_id IS NOT NULL);


--
-- Name: template_saved; Type: INDEX; Schema: templates; Owner: -
--

CREATE INDEX template_saved ON templates.participation USING btree (account_id, template_id) WHERE saved;


--
-- Name: template_subjects; Type: INDEX; Schema: templates; Owner: -
--

CREATE INDEX template_subjects ON templates.creation_template_revision USING gin (subject_ids);


--
-- Name: template_tags; Type: INDEX; Schema: templates; Owner: -
--

CREATE INDEX template_tags ON templates.creation_template_revision USING gin (tags);


--
-- Name: template_terms; Type: INDEX; Schema: templates; Owner: -
--

CREATE INDEX template_terms ON templates.creation_template_revision USING gin (to_tsvector('simple'::regconfig, ((title || ' '::text) || description)));


--
-- Name: creation_template_revision creation_template_revision_route_template_id_fkey; Type: FK CONSTRAINT; Schema: templates; Owner: -
--

ALTER TABLE ONLY templates.creation_template_revision
    ADD CONSTRAINT creation_template_revision_route_template_id_fkey FOREIGN KEY (route, template_id) REFERENCES templates.creation_template(route, id) ON DELETE CASCADE;


--
-- Name: participation participation_route_template_id_fkey; Type: FK CONSTRAINT; Schema: templates; Owner: -
--

ALTER TABLE ONLY templates.participation
    ADD CONSTRAINT participation_route_template_id_fkey FOREIGN KEY (route, template_id) REFERENCES templates.creation_template(route, id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--


