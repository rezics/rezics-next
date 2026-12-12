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
-- Name: atlas; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA atlas;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: publication; Type: TABLE; Schema: atlas; Owner: -
--

CREATE TABLE atlas.publication (
    route integer NOT NULL,
    id uuid NOT NULL,
    owner_id uuid NOT NULL,
    realm_id uuid,
    version integer DEFAULT 1 NOT NULL,
    latest integer DEFAULT 1 NOT NULL,
    visibility text DEFAULT 'private'::text NOT NULL,
    retired boolean DEFAULT false NOT NULL,
    published integer,
    source_id uuid,
    source_revision integer,
    updated_at timestamp(3) with time zone NOT NULL,
    published_at timestamp(3) with time zone,
    CONSTRAINT publication_check CHECK (((published >= 1) AND (published <= latest))),
    CONSTRAINT publication_check1 CHECK (((source_id IS NULL) = (source_revision IS NULL))),
    CONSTRAINT publication_check2 CHECK (((published IS NULL) = (published_at IS NULL))),
    CONSTRAINT publication_check3 CHECK (((published IS NULL) = (visibility = 'private'::text))),
    CONSTRAINT publication_check4 CHECK (((NOT retired) OR (published IS NULL))),
    CONSTRAINT publication_check5 CHECK (((published IS NULL) OR ((realm_id IS NULL) = (visibility = 'public'::text)))),
    CONSTRAINT publication_latest_check CHECK ((latest > 0)),
    CONSTRAINT publication_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT publication_source_revision_check CHECK ((source_revision > 0)),
    CONSTRAINT publication_version_check CHECK ((version > 0)),
    CONSTRAINT publication_visibility_check CHECK ((visibility = ANY (ARRAY['private'::text, 'realm'::text, 'public'::text])))
);


--
-- Name: release; Type: TABLE; Schema: atlas; Owner: -
--

CREATE TABLE atlas.release (
    route integer NOT NULL,
    atlas_id uuid NOT NULL,
    revision integer NOT NULL,
    released_at timestamp(3) with time zone NOT NULL
);


--
-- Name: revision; Type: TABLE; Schema: atlas; Owner: -
--

CREATE TABLE atlas.revision (
    route integer NOT NULL,
    atlas_id uuid NOT NULL,
    revision integer NOT NULL,
    author_id uuid NOT NULL,
    title text NOT NULL,
    description text NOT NULL,
    subject_ids uuid[] NOT NULL,
    definition jsonb NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    CONSTRAINT revision_definition_check CHECK ((jsonb_typeof(definition) = 'object'::text)),
    CONSTRAINT revision_description_check CHECK ((char_length(description) <= 2000)),
    CONSTRAINT revision_revision_check CHECK ((revision > 0)),
    CONSTRAINT revision_subject_ids_check CHECK ((cardinality(subject_ids) <= 16)),
    CONSTRAINT revision_title_check CHECK (((char_length(title) >= 1) AND (char_length(title) <= 100)))
);


--
-- Name: publication publication_pkey; Type: CONSTRAINT; Schema: atlas; Owner: -
--

ALTER TABLE ONLY atlas.publication
    ADD CONSTRAINT publication_pkey PRIMARY KEY (route, id);


--
-- Name: release release_pkey; Type: CONSTRAINT; Schema: atlas; Owner: -
--

ALTER TABLE ONLY atlas.release
    ADD CONSTRAINT release_pkey PRIMARY KEY (route, atlas_id, revision);


--
-- Name: revision revision_pkey; Type: CONSTRAINT; Schema: atlas; Owner: -
--

ALTER TABLE ONLY atlas.revision
    ADD CONSTRAINT revision_pkey PRIMARY KEY (route, atlas_id, revision);


--
-- Name: atlas_managed; Type: INDEX; Schema: atlas; Owner: -
--

CREATE INDEX atlas_managed ON atlas.publication USING btree (realm_id, updated_at DESC, id DESC) WHERE (realm_id IS NOT NULL);


--
-- Name: atlas_personal; Type: INDEX; Schema: atlas; Owner: -
--

CREATE INDEX atlas_personal ON atlas.publication USING btree (owner_id, updated_at DESC, id DESC) WHERE (realm_id IS NULL);


--
-- Name: atlas_public; Type: INDEX; Schema: atlas; Owner: -
--

CREATE INDEX atlas_public ON atlas.publication USING btree (published_at DESC, id DESC) WHERE (visibility = 'public'::text);


--
-- Name: atlas_realm; Type: INDEX; Schema: atlas; Owner: -
--

CREATE INDEX atlas_realm ON atlas.publication USING btree (realm_id, published_at DESC, id DESC) WHERE (visibility = 'realm'::text);


--
-- Name: atlas_subjects; Type: INDEX; Schema: atlas; Owner: -
--

CREATE INDEX atlas_subjects ON atlas.revision USING gin (subject_ids);


--
-- Name: atlas_terms; Type: INDEX; Schema: atlas; Owner: -
--

CREATE INDEX atlas_terms ON atlas.revision USING gin (to_tsvector('simple'::regconfig, ((title || ' '::text) || description)));


--
-- Name: publication atlas_current_release; Type: FK CONSTRAINT; Schema: atlas; Owner: -
--

ALTER TABLE ONLY atlas.publication
    ADD CONSTRAINT atlas_current_release FOREIGN KEY (route, id, published) REFERENCES atlas.release(route, atlas_id, revision);


--
-- Name: publication atlas_latest_revision; Type: FK CONSTRAINT; Schema: atlas; Owner: -
--

ALTER TABLE ONLY atlas.publication
    ADD CONSTRAINT atlas_latest_revision FOREIGN KEY (route, id, latest) REFERENCES atlas.revision(route, atlas_id, revision) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: release release_route_atlas_id_revision_fkey; Type: FK CONSTRAINT; Schema: atlas; Owner: -
--

ALTER TABLE ONLY atlas.release
    ADD CONSTRAINT release_route_atlas_id_revision_fkey FOREIGN KEY (route, atlas_id, revision) REFERENCES atlas.revision(route, atlas_id, revision) ON DELETE CASCADE;


--
-- Name: revision revision_route_atlas_id_fkey; Type: FK CONSTRAINT; Schema: atlas; Owner: -
--

ALTER TABLE ONLY atlas.revision
    ADD CONSTRAINT revision_route_atlas_id_fkey FOREIGN KEY (route, atlas_id) REFERENCES atlas.publication(route, id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--


