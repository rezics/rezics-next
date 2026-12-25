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
-- Name: paths; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA paths;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: binding; Type: TABLE; Schema: paths; Owner: -
--

CREATE TABLE paths.binding (
    route integer NOT NULL,
    namespace_id uuid NOT NULL,
    path text NOT NULL COLLATE pg_catalog."C",
    family text NOT NULL,
    target_id text NOT NULL,
    zone_key text DEFAULT ''::text NOT NULL,
    is_primary boolean NOT NULL,
    retired boolean DEFAULT false NOT NULL,
    revision integer DEFAULT 1 NOT NULL,
    CONSTRAINT binding_check CHECK ((NOT (retired AND is_primary))),
    CONSTRAINT binding_check1 CHECK (((family = 'zone-page'::text) = (zone_key <> ''::text))),
    CONSTRAINT binding_family_check CHECK ((family = ANY (ARRAY['subject'::text, 'post'::text, 'thread'::text, 'realm'::text, 'collection'::text, 'conversation'::text, 'zone'::text, 'zone-page'::text, 'namespace'::text, 'account'::text, 'launcher-package'::text, 'plugin'::text]))),
    CONSTRAINT binding_path_check CHECK (((octet_length(path) >= 1) AND (octet_length(path) <= 512))),
    CONSTRAINT binding_revision_check CHECK ((revision > 0)),
    CONSTRAINT binding_target_id_check CHECK (((octet_length(target_id) >= 1) AND (octet_length(target_id) <= 256)))
);


--
-- Name: namespace; Type: TABLE; Schema: paths; Owner: -
--

CREATE TABLE paths.namespace (
    route integer NOT NULL,
    id uuid NOT NULL,
    owner_id uuid,
    title text NOT NULL,
    policy text NOT NULL,
    visibility text NOT NULL,
    grants jsonb DEFAULT '[]'::jsonb NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    CONSTRAINT namespace_check CHECK (((owner_id IS NULL) = (id = '1e0dc248-77b3-8873-a79f-281c12658b55'::uuid))),
    CONSTRAINT namespace_grants_check CHECK (((jsonb_typeof(grants) = 'array'::text) AND (jsonb_array_length(grants) <= 16))),
    CONSTRAINT namespace_policy_check CHECK ((policy = ANY (ARRAY['exact'::text, 'folded'::text, 'npm'::text]))),
    CONSTRAINT namespace_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT namespace_title_check CHECK (((char_length(title) >= 1) AND (char_length(title) <= 120))),
    CONSTRAINT namespace_version_check CHECK ((version > 0)),
    CONSTRAINT namespace_visibility_check CHECK ((visibility = ANY (ARRAY['public'::text, 'private'::text])))
);


--
-- Name: binding binding_pkey; Type: CONSTRAINT; Schema: paths; Owner: -
--

ALTER TABLE ONLY paths.binding
    ADD CONSTRAINT binding_pkey PRIMARY KEY (route, namespace_id, path);


--
-- Name: namespace namespace_pkey; Type: CONSTRAINT; Schema: paths; Owner: -
--

ALTER TABLE ONLY paths.namespace
    ADD CONSTRAINT namespace_pkey PRIMARY KEY (route, id);


--
-- Name: path_names; Type: INDEX; Schema: paths; Owner: -
--

CREATE INDEX path_names ON paths.binding USING btree (route, namespace_id, path) WHERE (NOT retired);


--
-- Name: path_owner; Type: INDEX; Schema: paths; Owner: -
--

CREATE INDEX path_owner ON paths.namespace USING btree (route, owner_id, id);


--
-- Name: path_primary; Type: INDEX; Schema: paths; Owner: -
--

CREATE UNIQUE INDEX path_primary ON paths.binding USING btree (route, namespace_id, family, target_id, zone_key) WHERE is_primary;


--
-- Name: path_target; Type: INDEX; Schema: paths; Owner: -
--

CREATE INDEX path_target ON paths.binding USING btree (route, namespace_id, family, target_id, zone_key, is_primary DESC, path) WHERE (NOT retired);


--
-- Name: binding binding_route_namespace_id_fkey; Type: FK CONSTRAINT; Schema: paths; Owner: -
--

ALTER TABLE ONLY paths.binding
    ADD CONSTRAINT binding_route_namespace_id_fkey FOREIGN KEY (route, namespace_id) REFERENCES paths.namespace(route, id);


--
-- PostgreSQL database dump complete
--


