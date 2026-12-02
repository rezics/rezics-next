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
-- Name: geo_spatial; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA geo_spatial;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: anchor; Type: TABLE; Schema: geo_spatial; Owner: -
--

CREATE TABLE geo_spatial.anchor (
    id uuid NOT NULL,
    current_version_id uuid NOT NULL,
    frame_id uuid NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: anchor_version; Type: TABLE; Schema: geo_spatial; Owner: -
--

CREATE TABLE geo_spatial.anchor_version (
    id uuid NOT NULL,
    version_id uuid NOT NULL,
    frame_id uuid NOT NULL,
    frame_version_id uuid NOT NULL,
    selector jsonb NOT NULL,
    CONSTRAINT anchor_version_selector_check CHECK ((jsonb_typeof(selector) = 'object'::text))
);


--
-- Name: binding; Type: TABLE; Schema: geo_spatial; Owner: -
--

CREATE TABLE geo_spatial.binding (
    id uuid NOT NULL,
    current_version_id uuid NOT NULL,
    anchor_id uuid NOT NULL,
    frame_id uuid NOT NULL,
    source_kind text NOT NULL,
    post_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    frame_slot smallint NOT NULL,
    source_slot smallint NOT NULL,
    deleted_at timestamp with time zone,
    CONSTRAINT binding_frame_slot_check CHECK (((frame_slot >= 1) AND (frame_slot <= 64))),
    CONSTRAINT binding_source_kind_check CHECK ((source_kind = ANY (ARRAY['post'::text, 'discussion'::text]))),
    CONSTRAINT binding_source_slot_check CHECK (((source_slot >= 1) AND (source_slot <= 64)))
);


--
-- Name: binding_version; Type: TABLE; Schema: geo_spatial; Owner: -
--

CREATE TABLE geo_spatial.binding_version (
    id uuid NOT NULL,
    version_id uuid NOT NULL,
    anchor_id uuid NOT NULL,
    anchor_version_id uuid NOT NULL,
    source_revision_id uuid NOT NULL
);


--
-- Name: frame; Type: TABLE; Schema: geo_spatial; Owner: -
--

CREATE TABLE geo_spatial.frame (
    id uuid NOT NULL,
    current_version_id uuid NOT NULL,
    scope_kind text NOT NULL,
    scope_id uuid NOT NULL,
    deleted_at timestamp with time zone,
    CONSTRAINT frame_scope_kind_check CHECK ((scope_kind = ANY (ARRAY['public'::text, 'private'::text, 'realm'::text])))
);


--
-- Name: frame_version; Type: TABLE; Schema: geo_spatial; Owner: -
--

CREATE TABLE geo_spatial.frame_version (
    id uuid NOT NULL,
    version_id uuid NOT NULL,
    definition jsonb NOT NULL,
    CONSTRAINT frame_version_definition_check CHECK ((jsonb_typeof(definition) = 'object'::text))
);


--
-- Name: anchor anchor_id_frame_id_key; Type: CONSTRAINT; Schema: geo_spatial; Owner: -
--

ALTER TABLE ONLY geo_spatial.anchor
    ADD CONSTRAINT anchor_id_frame_id_key UNIQUE (id, frame_id);


--
-- Name: anchor anchor_pkey; Type: CONSTRAINT; Schema: geo_spatial; Owner: -
--

ALTER TABLE ONLY geo_spatial.anchor
    ADD CONSTRAINT anchor_pkey PRIMARY KEY (id);


--
-- Name: anchor_version anchor_version_pkey; Type: CONSTRAINT; Schema: geo_spatial; Owner: -
--

ALTER TABLE ONLY geo_spatial.anchor_version
    ADD CONSTRAINT anchor_version_pkey PRIMARY KEY (id, version_id);


--
-- Name: binding binding_id_anchor_id_key; Type: CONSTRAINT; Schema: geo_spatial; Owner: -
--

ALTER TABLE ONLY geo_spatial.binding
    ADD CONSTRAINT binding_id_anchor_id_key UNIQUE (id, anchor_id);


--
-- Name: binding binding_pkey; Type: CONSTRAINT; Schema: geo_spatial; Owner: -
--

ALTER TABLE ONLY geo_spatial.binding
    ADD CONSTRAINT binding_pkey PRIMARY KEY (id);


--
-- Name: binding_version binding_version_pkey; Type: CONSTRAINT; Schema: geo_spatial; Owner: -
--

ALTER TABLE ONLY geo_spatial.binding_version
    ADD CONSTRAINT binding_version_pkey PRIMARY KEY (id, version_id);


--
-- Name: frame frame_pkey; Type: CONSTRAINT; Schema: geo_spatial; Owner: -
--

ALTER TABLE ONLY geo_spatial.frame
    ADD CONSTRAINT frame_pkey PRIMARY KEY (id);


--
-- Name: frame_version frame_version_pkey; Type: CONSTRAINT; Schema: geo_spatial; Owner: -
--

ALTER TABLE ONLY geo_spatial.frame_version
    ADD CONSTRAINT frame_version_pkey PRIMARY KEY (id, version_id);


--
-- Name: spatial_binding_anchor; Type: INDEX; Schema: geo_spatial; Owner: -
--

CREATE INDEX spatial_binding_anchor ON geo_spatial.binding USING btree (anchor_id) WHERE (deleted_at IS NULL);


--
-- Name: spatial_binding_frame_slot; Type: INDEX; Schema: geo_spatial; Owner: -
--

CREATE UNIQUE INDEX spatial_binding_frame_slot ON geo_spatial.binding USING btree (frame_id, frame_slot) WHERE (deleted_at IS NULL);


--
-- Name: spatial_binding_source_slot; Type: INDEX; Schema: geo_spatial; Owner: -
--

CREATE UNIQUE INDEX spatial_binding_source_slot ON geo_spatial.binding USING btree (source_kind, post_id, source_slot) WHERE (deleted_at IS NULL);


--
-- Name: anchor anchor_current_version; Type: FK CONSTRAINT; Schema: geo_spatial; Owner: -
--

ALTER TABLE ONLY geo_spatial.anchor
    ADD CONSTRAINT anchor_current_version FOREIGN KEY (id, current_version_id) REFERENCES geo_spatial.anchor_version(id, version_id) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: anchor anchor_frame_id_fkey; Type: FK CONSTRAINT; Schema: geo_spatial; Owner: -
--

ALTER TABLE ONLY geo_spatial.anchor
    ADD CONSTRAINT anchor_frame_id_fkey FOREIGN KEY (frame_id) REFERENCES geo_spatial.frame(id);


--
-- Name: anchor_version anchor_version_frame_id_frame_version_id_fkey; Type: FK CONSTRAINT; Schema: geo_spatial; Owner: -
--

ALTER TABLE ONLY geo_spatial.anchor_version
    ADD CONSTRAINT anchor_version_frame_id_frame_version_id_fkey FOREIGN KEY (frame_id, frame_version_id) REFERENCES geo_spatial.frame_version(id, version_id);


--
-- Name: anchor_version anchor_version_id_frame_id_fkey; Type: FK CONSTRAINT; Schema: geo_spatial; Owner: -
--

ALTER TABLE ONLY geo_spatial.anchor_version
    ADD CONSTRAINT anchor_version_id_frame_id_fkey FOREIGN KEY (id, frame_id) REFERENCES geo_spatial.anchor(id, frame_id);


--
-- Name: binding binding_anchor_id_frame_id_fkey; Type: FK CONSTRAINT; Schema: geo_spatial; Owner: -
--

ALTER TABLE ONLY geo_spatial.binding
    ADD CONSTRAINT binding_anchor_id_frame_id_fkey FOREIGN KEY (anchor_id, frame_id) REFERENCES geo_spatial.anchor(id, frame_id);


--
-- Name: binding binding_current_version; Type: FK CONSTRAINT; Schema: geo_spatial; Owner: -
--

ALTER TABLE ONLY geo_spatial.binding
    ADD CONSTRAINT binding_current_version FOREIGN KEY (id, current_version_id) REFERENCES geo_spatial.binding_version(id, version_id) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: binding_version binding_version_anchor_id_anchor_version_id_fkey; Type: FK CONSTRAINT; Schema: geo_spatial; Owner: -
--

ALTER TABLE ONLY geo_spatial.binding_version
    ADD CONSTRAINT binding_version_anchor_id_anchor_version_id_fkey FOREIGN KEY (anchor_id, anchor_version_id) REFERENCES geo_spatial.anchor_version(id, version_id);


--
-- Name: binding_version binding_version_id_anchor_id_fkey; Type: FK CONSTRAINT; Schema: geo_spatial; Owner: -
--

ALTER TABLE ONLY geo_spatial.binding_version
    ADD CONSTRAINT binding_version_id_anchor_id_fkey FOREIGN KEY (id, anchor_id) REFERENCES geo_spatial.binding(id, anchor_id);


--
-- Name: frame frame_current_version; Type: FK CONSTRAINT; Schema: geo_spatial; Owner: -
--

ALTER TABLE ONLY geo_spatial.frame
    ADD CONSTRAINT frame_current_version FOREIGN KEY (id, current_version_id) REFERENCES geo_spatial.frame_version(id, version_id) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: frame_version frame_version_id_fkey; Type: FK CONSTRAINT; Schema: geo_spatial; Owner: -
--

ALTER TABLE ONLY geo_spatial.frame_version
    ADD CONSTRAINT frame_version_id_fkey FOREIGN KEY (id) REFERENCES geo_spatial.frame(id);


--
-- PostgreSQL database dump complete
--


