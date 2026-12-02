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
-- Name: geo; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA geo;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: gazetteer_boundary_binding; Type: TABLE; Schema: geo; Owner: -
--

CREATE TABLE geo.gazetteer_boundary_binding (
    source text NOT NULL,
    external_id text NOT NULL,
    wikidata_id text NOT NULL,
    record_revision text NOT NULL,
    digest text NOT NULL
);


--
-- Name: gazetteer_boundary_candidate; Type: TABLE; Schema: geo; Owner: -
--

CREATE TABLE geo.gazetteer_boundary_candidate (
    candidate_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    snapshot jsonb NOT NULL
);


--
-- Name: gazetteer_candidate; Type: TABLE; Schema: geo; Owner: -
--

CREATE TABLE geo.gazetteer_candidate (
    candidate_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    source text NOT NULL,
    external_id text NOT NULL,
    record_revision bigint NOT NULL,
    digest text NOT NULL,
    snapshot jsonb NOT NULL,
    CONSTRAINT gazetteer_candidate_record_revision_check CHECK ((record_revision > 0))
);


--
-- Name: gazetteer_correspondence; Type: TABLE; Schema: geo; Owner: -
--

CREATE TABLE geo.gazetteer_correspondence (
    source text NOT NULL,
    external_id text NOT NULL,
    subject_id uuid NOT NULL,
    version_id uuid NOT NULL,
    record_revision bigint NOT NULL,
    digest text NOT NULL,
    retirement jsonb
);


--
-- Name: gazetteer_head; Type: TABLE; Schema: geo; Owner: -
--

CREATE TABLE geo.gazetteer_head (
    subject_id uuid NOT NULL,
    version_id uuid NOT NULL,
    generation bigint NOT NULL,
    retirement jsonb,
    retirement_id uuid,
    CONSTRAINT gazetteer_head_check CHECK (((retirement IS NULL) = (retirement_id IS NULL))),
    CONSTRAINT gazetteer_head_generation_check CHECK ((generation > 0))
);


--
-- Name: gazetteer_retirement; Type: TABLE; Schema: geo; Owner: -
--

CREATE TABLE geo.gazetteer_retirement (
    retirement_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    version_id uuid NOT NULL,
    transition jsonb NOT NULL
);


--
-- Name: gazetteer_search; Type: TABLE; Schema: geo; Owner: -
--

CREATE TABLE geo.gazetteer_search (
    subject_id uuid NOT NULL,
    search_key text NOT NULL COLLATE pg_catalog."C",
    match_kind smallint NOT NULL,
    postal_key text COLLATE pg_catalog."C",
    CONSTRAINT gazetteer_search_match_kind_check CHECK (((match_kind >= 0) AND (match_kind <= 3)))
);


--
-- Name: gazetteer_search_parent; Type: TABLE; Schema: geo; Owner: -
--

CREATE TABLE geo.gazetteer_search_parent (
    parent_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    search_key text NOT NULL COLLATE pg_catalog."C",
    match_kind smallint NOT NULL,
    postal_key text COLLATE pg_catalog."C",
    CONSTRAINT gazetteer_search_parent_match_kind_check CHECK (((match_kind >= 0) AND (match_kind <= 3)))
);


--
-- Name: gazetteer_version; Type: TABLE; Schema: geo; Owner: -
--

CREATE TABLE geo.gazetteer_version (
    version_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    candidate_id uuid NOT NULL,
    previous_version_id uuid,
    generation bigint NOT NULL,
    selected_at timestamp with time zone NOT NULL,
    parents uuid[] NOT NULL,
    geometry_version_id uuid,
    parent_claims jsonb NOT NULL,
    geometry_claim_id text,
    boundary_candidate_id uuid,
    CONSTRAINT gazetteer_version_generation_check CHECK ((generation > 0)),
    CONSTRAINT gazetteer_version_selected_geometry CHECK ((((num_nonnulls(geometry_claim_id, boundary_candidate_id) = 0) AND (geometry_version_id IS NULL)) OR ((num_nonnulls(geometry_claim_id, boundary_candidate_id) = 1) AND (geometry_version_id IS NOT NULL) AND (geometry_version_id = version_id))))
);


--
-- Name: gazetteer_boundary_binding gazetteer_boundary_binding_pkey; Type: CONSTRAINT; Schema: geo; Owner: -
--

ALTER TABLE ONLY geo.gazetteer_boundary_binding
    ADD CONSTRAINT gazetteer_boundary_binding_pkey PRIMARY KEY (source, external_id);


--
-- Name: gazetteer_boundary_candidate gazetteer_boundary_candidate_pkey; Type: CONSTRAINT; Schema: geo; Owner: -
--

ALTER TABLE ONLY geo.gazetteer_boundary_candidate
    ADD CONSTRAINT gazetteer_boundary_candidate_pkey PRIMARY KEY (candidate_id);


--
-- Name: gazetteer_candidate gazetteer_candidate_pkey; Type: CONSTRAINT; Schema: geo; Owner: -
--

ALTER TABLE ONLY geo.gazetteer_candidate
    ADD CONSTRAINT gazetteer_candidate_pkey PRIMARY KEY (candidate_id);


--
-- Name: gazetteer_candidate gazetteer_candidate_subject_id_source_external_id_record_re_key; Type: CONSTRAINT; Schema: geo; Owner: -
--

ALTER TABLE ONLY geo.gazetteer_candidate
    ADD CONSTRAINT gazetteer_candidate_subject_id_source_external_id_record_re_key UNIQUE (subject_id, source, external_id, record_revision, digest);


--
-- Name: gazetteer_correspondence gazetteer_correspondence_pkey; Type: CONSTRAINT; Schema: geo; Owner: -
--

ALTER TABLE ONLY geo.gazetteer_correspondence
    ADD CONSTRAINT gazetteer_correspondence_pkey PRIMARY KEY (source, external_id);


--
-- Name: gazetteer_head gazetteer_head_pkey; Type: CONSTRAINT; Schema: geo; Owner: -
--

ALTER TABLE ONLY geo.gazetteer_head
    ADD CONSTRAINT gazetteer_head_pkey PRIMARY KEY (subject_id);


--
-- Name: gazetteer_retirement gazetteer_retirement_pkey; Type: CONSTRAINT; Schema: geo; Owner: -
--

ALTER TABLE ONLY geo.gazetteer_retirement
    ADD CONSTRAINT gazetteer_retirement_pkey PRIMARY KEY (retirement_id);


--
-- Name: gazetteer_search_parent gazetteer_search_parent_pkey; Type: CONSTRAINT; Schema: geo; Owner: -
--

ALTER TABLE ONLY geo.gazetteer_search_parent
    ADD CONSTRAINT gazetteer_search_parent_pkey PRIMARY KEY (parent_id, search_key, subject_id);


--
-- Name: gazetteer_search gazetteer_search_pkey; Type: CONSTRAINT; Schema: geo; Owner: -
--

ALTER TABLE ONLY geo.gazetteer_search
    ADD CONSTRAINT gazetteer_search_pkey PRIMARY KEY (subject_id, search_key);


--
-- Name: gazetteer_version gazetteer_version_pkey; Type: CONSTRAINT; Schema: geo; Owner: -
--

ALTER TABLE ONLY geo.gazetteer_version
    ADD CONSTRAINT gazetteer_version_pkey PRIMARY KEY (version_id);


--
-- Name: gazetteer_search_parent_cleanup; Type: INDEX; Schema: geo; Owner: -
--

CREATE INDEX gazetteer_search_parent_cleanup ON geo.gazetteer_search_parent USING btree (subject_id);


--
-- Name: gazetteer_search_parent_postal_prefix; Type: INDEX; Schema: geo; Owner: -
--

CREATE INDEX gazetteer_search_parent_postal_prefix ON geo.gazetteer_search_parent USING btree (parent_id, postal_key, search_key, subject_id) INCLUDE (match_kind) WHERE (postal_key IS NOT NULL);


--
-- Name: gazetteer_search_parent_subject; Type: INDEX; Schema: geo; Owner: -
--

CREATE INDEX gazetteer_search_parent_subject ON geo.gazetteer_search_parent USING btree (parent_id, subject_id);


--
-- Name: gazetteer_search_postal_prefix; Type: INDEX; Schema: geo; Owner: -
--

CREATE INDEX gazetteer_search_postal_prefix ON geo.gazetteer_search USING btree (postal_key, search_key, subject_id) INCLUDE (match_kind) WHERE (postal_key IS NOT NULL);


--
-- Name: gazetteer_search_prefix; Type: INDEX; Schema: geo; Owner: -
--

CREATE INDEX gazetteer_search_prefix ON geo.gazetteer_search USING btree (search_key, subject_id) INCLUDE (match_kind);


--
-- Name: gazetteer_correspondence gazetteer_correspondence_version_id_fkey; Type: FK CONSTRAINT; Schema: geo; Owner: -
--

ALTER TABLE ONLY geo.gazetteer_correspondence
    ADD CONSTRAINT gazetteer_correspondence_version_id_fkey FOREIGN KEY (version_id) REFERENCES geo.gazetteer_version(version_id);


--
-- Name: gazetteer_head gazetteer_head_version_id_fkey; Type: FK CONSTRAINT; Schema: geo; Owner: -
--

ALTER TABLE ONLY geo.gazetteer_head
    ADD CONSTRAINT gazetteer_head_version_id_fkey FOREIGN KEY (version_id) REFERENCES geo.gazetteer_version(version_id);


--
-- Name: gazetteer_retirement gazetteer_retirement_version_id_fkey; Type: FK CONSTRAINT; Schema: geo; Owner: -
--

ALTER TABLE ONLY geo.gazetteer_retirement
    ADD CONSTRAINT gazetteer_retirement_version_id_fkey FOREIGN KEY (version_id) REFERENCES geo.gazetteer_version(version_id);


--
-- Name: gazetteer_search_parent gazetteer_search_parent_subject_id_fkey; Type: FK CONSTRAINT; Schema: geo; Owner: -
--

ALTER TABLE ONLY geo.gazetteer_search_parent
    ADD CONSTRAINT gazetteer_search_parent_subject_id_fkey FOREIGN KEY (subject_id) REFERENCES geo.gazetteer_head(subject_id);


--
-- Name: gazetteer_search gazetteer_search_subject_id_fkey; Type: FK CONSTRAINT; Schema: geo; Owner: -
--

ALTER TABLE ONLY geo.gazetteer_search
    ADD CONSTRAINT gazetteer_search_subject_id_fkey FOREIGN KEY (subject_id) REFERENCES geo.gazetteer_head(subject_id);


--
-- Name: gazetteer_version gazetteer_version_boundary_candidate_id_fkey; Type: FK CONSTRAINT; Schema: geo; Owner: -
--

ALTER TABLE ONLY geo.gazetteer_version
    ADD CONSTRAINT gazetteer_version_boundary_candidate_id_fkey FOREIGN KEY (boundary_candidate_id) REFERENCES geo.gazetteer_boundary_candidate(candidate_id);


--
-- Name: gazetteer_version gazetteer_version_candidate_id_fkey; Type: FK CONSTRAINT; Schema: geo; Owner: -
--

ALTER TABLE ONLY geo.gazetteer_version
    ADD CONSTRAINT gazetteer_version_candidate_id_fkey FOREIGN KEY (candidate_id) REFERENCES geo.gazetteer_candidate(candidate_id);


--
-- Name: gazetteer_version gazetteer_version_previous_version_id_fkey; Type: FK CONSTRAINT; Schema: geo; Owner: -
--

ALTER TABLE ONLY geo.gazetteer_version
    ADD CONSTRAINT gazetteer_version_previous_version_id_fkey FOREIGN KEY (previous_version_id) REFERENCES geo.gazetteer_version(version_id);


--
-- PostgreSQL database dump complete
--


