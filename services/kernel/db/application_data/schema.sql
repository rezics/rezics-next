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
-- Name: application_data; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA application_data;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: namespace; Type: TABLE; Schema: application_data; Owner: -
--

CREATE TABLE application_data.namespace (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    app text NOT NULL COLLATE pg_catalog."C",
    generation integer DEFAULT 0 NOT NULL,
    change_no bigint DEFAULT 0 NOT NULL,
    record_count integer DEFAULT 0 NOT NULL,
    used_bytes integer DEFAULT 0 NOT NULL,
    CONSTRAINT namespace_change_no_check CHECK (((change_no >= 0) AND (change_no <= '9007199254740991'::bigint))),
    CONSTRAINT namespace_generation_check CHECK ((generation >= 0)),
    CONSTRAINT namespace_record_count_check CHECK (((record_count >= 0) AND (record_count <= 4096))),
    CONSTRAINT namespace_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT namespace_used_bytes_check CHECK (((used_bytes >= 0) AND (used_bytes <= 8388608)))
);


--
-- Name: record; Type: TABLE; Schema: application_data; Owner: -
--

CREATE TABLE application_data.record (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    app text NOT NULL COLLATE pg_catalog."C",
    kind text NOT NULL COLLATE pg_catalog."C",
    record_id text NOT NULL COLLATE pg_catalog."C",
    revision integer NOT NULL,
    change_no bigint NOT NULL,
    value jsonb,
    bytes integer NOT NULL,
    CONSTRAINT record_bytes_check CHECK (((bytes >= 0) AND (bytes <= 196608))),
    CONSTRAINT record_change_no_check CHECK (((change_no >= 1) AND (change_no <= '9007199254740991'::bigint))),
    CONSTRAINT record_check CHECK ((((value IS NULL) AND (bytes = 0)) OR ((value IS NOT NULL) AND (jsonb_typeof(value) = 'object'::text) AND (bytes > 0)))),
    CONSTRAINT record_revision_check CHECK ((revision > 0))
);


--
-- Name: namespace namespace_pkey; Type: CONSTRAINT; Schema: application_data; Owner: -
--

ALTER TABLE ONLY application_data.namespace
    ADD CONSTRAINT namespace_pkey PRIMARY KEY (route, account_id, app);


--
-- Name: record record_pkey; Type: CONSTRAINT; Schema: application_data; Owner: -
--

ALTER TABLE ONLY application_data.record
    ADD CONSTRAINT record_pkey PRIMARY KEY (route, account_id, app, kind, record_id);


--
-- Name: record record_route_account_id_app_change_no_key; Type: CONSTRAINT; Schema: application_data; Owner: -
--

ALTER TABLE ONLY application_data.record
    ADD CONSTRAINT record_route_account_id_app_change_no_key UNIQUE (route, account_id, app, change_no);


--
-- Name: gamebook_selected_options; Type: INDEX; Schema: application_data; Owner: -
--

CREATE INDEX gamebook_selected_options ON application_data.record USING gin (jsonb_path_query_array(value, '$."visits"[*]."selected"[*]'::jsonpath)) WHERE ((app = 'gamebook'::text) AND (kind = 'page'::text));


--
-- Name: record record_route_account_id_app_fkey; Type: FK CONSTRAINT; Schema: application_data; Owner: -
--

ALTER TABLE ONLY application_data.record
    ADD CONSTRAINT record_route_account_id_app_fkey FOREIGN KEY (route, account_id, app) REFERENCES application_data.namespace(route, account_id, app) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--


