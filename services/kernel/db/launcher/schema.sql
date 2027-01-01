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
-- Name: launcher; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA launcher;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: package; Type: TABLE; Schema: launcher; Owner: -
--

CREATE TABLE launcher.package (
    id text NOT NULL COLLATE pg_catalog."C",
    kind text NOT NULL,
    publisher text NOT NULL,
    title text NOT NULL,
    title_key text NOT NULL COLLATE pg_catalog."C",
    summary text NOT NULL,
    subject_id uuid,
    live_count bigint NOT NULL,
    repository text,
    repository_id bigint,
    CONSTRAINT package_kind_check CHECK ((kind = ANY (ARRAY['overlay-panel'::text, 'minecraft-mod'::text, 'native-game'::text, 'workbench-extension'::text]))),
    CONSTRAINT package_live_count_check CHECK ((live_count >= 0)),
    CONSTRAINT package_repository_check CHECK (((kind = 'workbench-extension'::text) = ((repository IS NOT NULL) AND (repository_id IS NOT NULL))))
);


--
-- Name: publisher; Type: TABLE; Schema: launcher; Owner: -
--

CREATE TABLE launcher.publisher (
    route integer DEFAULT 0 NOT NULL,
    namespace text NOT NULL,
    account_id uuid,
    publisher text NOT NULL,
    public_key text NOT NULL,
    CONSTRAINT publisher_route_check CHECK ((route = 0))
);


--
-- Name: release; Type: TABLE; Schema: launcher; Owner: -
--

CREATE TABLE launcher.release (
    package_id text NOT NULL COLLATE pg_catalog."C",
    id text NOT NULL COLLATE pg_catalog."C",
    version text NOT NULL,
    compatibility jsonb NOT NULL,
    artifact_url text,
    artifact_size bigint,
    artifact_sha256 text,
    requirements jsonb NOT NULL,
    published_at timestamp(3) with time zone NOT NULL,
    withdrawn_at timestamp with time zone,
    provenance jsonb,
    artifacts jsonb,
    extension jsonb,
    revoked_at timestamp with time zone,
    reason text,
    artifact_mirrors jsonb,
    CONSTRAINT release_artifact_kind_check CHECK (
CASE (compatibility ->> 'kind'::text)
    WHEN 'native-game'::text THEN ((artifact_url IS NULL) AND (artifact_size IS NULL) AND (artifact_sha256 IS NULL) AND (provenance IS NOT NULL) AND (jsonb_typeof(provenance) = 'object'::text) AND
    CASE jsonb_typeof(artifacts)
        WHEN 'array'::text THEN ((jsonb_array_length(artifacts) >= 1) AND (jsonb_array_length(artifacts) <= 4))
        ELSE false
    END AND (requirements = '[]'::jsonb))
    ELSE ((artifact_url IS NOT NULL) AND (artifact_size IS NOT NULL) AND (artifact_sha256 IS NOT NULL) AND (provenance IS NULL) AND (artifacts IS NULL))
END),
    CONSTRAINT release_artifact_mirrors_check CHECK (((artifact_mirrors IS NULL) OR ((artifact_url IS NOT NULL) AND (extension IS NULL) AND (jsonb_typeof(artifact_mirrors) = 'array'::text) AND ((jsonb_array_length(artifact_mirrors) >= 1) AND (jsonb_array_length(artifact_mirrors) <= 4))))),
    CONSTRAINT release_artifact_sha256_check CHECK ((artifact_sha256 ~ '^[a-f0-9]{64}$'::text)),
    CONSTRAINT release_artifact_size_check CHECK (((artifact_size >= 1) AND (artifact_size <= '2147483648'::bigint))),
    CONSTRAINT release_extension_check CHECK (((((compatibility ->> 'kind'::text) = 'workbench-extension'::text) = (extension IS NOT NULL)) AND ((revoked_at IS NULL) = (reason IS NULL)) AND ((extension IS NOT NULL) OR (revoked_at IS NULL))))
);


--
-- Name: report; Type: TABLE; Schema: launcher; Owner: -
--

CREATE TABLE launcher.report (
    route integer DEFAULT 0 NOT NULL,
    id uuid NOT NULL,
    package_id text NOT NULL COLLATE pg_catalog."C",
    release_id text NOT NULL COLLATE pg_catalog."C",
    reporter uuid NOT NULL,
    reason text NOT NULL,
    created_at timestamp with time zone NOT NULL,
    resolved_at timestamp with time zone,
    decision text,
    CONSTRAINT report_decision_check CHECK ((decision = ANY (ARRAY['dismissed'::text, 'withdrawn'::text, 'revoked'::text]))),
    CONSTRAINT report_route_check CHECK ((route = 0))
);


--
-- Name: submission; Type: TABLE; Schema: launcher; Owner: -
--

CREATE TABLE launcher.submission (
    route integer DEFAULT 0 NOT NULL,
    account_id uuid NOT NULL,
    package_id text NOT NULL,
    digest text NOT NULL,
    submitted_at timestamp with time zone NOT NULL,
    CONSTRAINT submission_route_check CHECK ((route = 0))
);


--
-- Name: package package_pkey; Type: CONSTRAINT; Schema: launcher; Owner: -
--

ALTER TABLE ONLY launcher.package
    ADD CONSTRAINT package_pkey PRIMARY KEY (id);


--
-- Name: publisher publisher_pkey; Type: CONSTRAINT; Schema: launcher; Owner: -
--

ALTER TABLE ONLY launcher.publisher
    ADD CONSTRAINT publisher_pkey PRIMARY KEY (namespace);


--
-- Name: release release_pkey; Type: CONSTRAINT; Schema: launcher; Owner: -
--

ALTER TABLE ONLY launcher.release
    ADD CONSTRAINT release_pkey PRIMARY KEY (package_id, id);


--
-- Name: report report_pkey; Type: CONSTRAINT; Schema: launcher; Owner: -
--

ALTER TABLE ONLY launcher.report
    ADD CONSTRAINT report_pkey PRIMARY KEY (id);


--
-- Name: report report_reporter_package_id_release_id_key; Type: CONSTRAINT; Schema: launcher; Owner: -
--

ALTER TABLE ONLY launcher.report
    ADD CONSTRAINT report_reporter_package_id_release_id_key UNIQUE (reporter, package_id, release_id);


--
-- Name: submission submission_pkey; Type: CONSTRAINT; Schema: launcher; Owner: -
--

ALTER TABLE ONLY launcher.submission
    ADD CONSTRAINT submission_pkey PRIMARY KEY (account_id, package_id);


--
-- Name: extension_history; Type: INDEX; Schema: launcher; Owner: -
--

CREATE INDEX extension_history ON launcher.release USING btree (package_id, published_at DESC, id DESC) WHERE (extension IS NOT NULL);


--
-- Name: package_kind_visible; Type: INDEX; Schema: launcher; Owner: -
--

CREATE INDEX package_kind_visible ON launcher.package USING btree (kind, id) WHERE (live_count > 0);


--
-- Name: package_subject_visible; Type: INDEX; Schema: launcher; Owner: -
--

CREATE INDEX package_subject_visible ON launcher.package USING btree (subject_id, id) WHERE ((live_count > 0) AND (kind = 'native-game'::text));


--
-- Name: package_title_visible; Type: INDEX; Schema: launcher; Owner: -
--

CREATE INDEX package_title_visible ON launcher.package USING btree (kind, title_key, id) WHERE (live_count > 0);


--
-- Name: publisher_by_owner; Type: INDEX; Schema: launcher; Owner: -
--

CREATE INDEX publisher_by_owner ON launcher.publisher USING btree (account_id, route, namespace);


--
-- Name: release_addon_version; Type: INDEX; Schema: launcher; Owner: -
--

CREATE UNIQUE INDEX release_addon_version ON launcher.release USING btree (package_id, version) WHERE (artifacts IS NULL);


--
-- Name: release_visible; Type: INDEX; Schema: launcher; Owner: -
--

CREATE INDEX release_visible ON launcher.release USING btree (package_id, published_at DESC, id DESC) WHERE ((withdrawn_at IS NULL) AND (revoked_at IS NULL));


--
-- Name: report_by_owner; Type: INDEX; Schema: launcher; Owner: -
--

CREATE INDEX report_by_owner ON launcher.report USING btree (reporter, route, id);


--
-- Name: report_queue; Type: INDEX; Schema: launcher; Owner: -
--

CREATE INDEX report_queue ON launcher.report USING btree (id) WHERE (resolved_at IS NULL);


--
-- Name: submission_expiration; Type: INDEX; Schema: launcher; Owner: -
--

CREATE INDEX submission_expiration ON launcher.submission USING btree (submitted_at, account_id, package_id);


--
-- Name: release release_package_id_fkey; Type: FK CONSTRAINT; Schema: launcher; Owner: -
--

ALTER TABLE ONLY launcher.release
    ADD CONSTRAINT release_package_id_fkey FOREIGN KEY (package_id) REFERENCES launcher.package(id);


--
-- Name: report report_package_id_release_id_fkey; Type: FK CONSTRAINT; Schema: launcher; Owner: -
--

ALTER TABLE ONLY launcher.report
    ADD CONSTRAINT report_package_id_release_id_fkey FOREIGN KEY (package_id, release_id) REFERENCES launcher.release(package_id, id);


--
-- PostgreSQL database dump complete
--


