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


--
-- Name: gamebook_choices(uuid, text, jsonb); Type: FUNCTION; Schema: application_data; Owner: -
--

CREATE FUNCTION application_data.gamebook_choices(owner_id uuid, page_id text, body jsonb) RETURNS text[]
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $_$
  SELECT ARRAY(
    SELECT owner_id::text || '/' || application_data.gamebook_edition(page_id) || '/' || hint.key
    FROM jsonb_path_query(body, '$.visits[*]') AS v(item)
    CROSS JOIN LATERAL jsonb_array_elements_text(jsonb_path_query_array(v.item, '$.selected[*]')) AS answer(option_id)
    CROSS JOIN LATERAL (VALUES (option_id), ('picked:' || (v.item->>'chosenAt') || '/' || option_id)) AS hint(key)
    WHERE hint.key IS NOT NULL
  )
$_$;


--
-- Name: gamebook_edition(text); Type: FUNCTION; Schema: application_data; Owner: -
--

CREATE FUNCTION application_data.gamebook_edition(record_id text) RETURNS text
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $$
  SELECT split_part(record_id, '/', 1) || '/' || split_part(record_id, '/', 2)
$$;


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
    row_id uuid DEFAULT gen_random_uuid() NOT NULL,
    deletion_id uuid,
    tombstone_id uuid,
    active_app text GENERATED ALWAYS AS (
CASE
    WHEN (deletion_id IS NULL) THEN app
    ELSE NULL::text
END) STORED COLLATE pg_catalog."C",
    CONSTRAINT record_bytes_check CHECK (((bytes >= 0) AND (bytes <= 196608))),
    CONSTRAINT record_change_no_check CHECK (((change_no >= 1) AND (change_no <= '9007199254740991'::bigint))),
    CONSTRAINT record_check CHECK ((((value IS NULL) AND (bytes = 0)) OR ((value IS NOT NULL) AND (jsonb_typeof(value) = 'object'::text) AND (bytes > 0)))),
    CONSTRAINT record_check1 CHECK (((tombstone_id IS NULL) OR (value IS NULL))),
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
    ADD CONSTRAINT record_pkey PRIMARY KEY (route, account_id, row_id);


--
-- Name: gamebook_catalogue_heads; Type: INDEX; Schema: application_data; Owner: -
--

CREATE INDEX gamebook_catalogue_heads ON application_data.record USING btree (route, account_id, split_part(record_id, '/'::text, 1), change_no DESC) WHERE ((deletion_id IS NULL) AND (app = 'gamebook'::text) AND (kind = 'head'::text));


--
-- Name: gamebook_edition_records; Type: INDEX; Schema: application_data; Owner: -
--

CREATE INDEX gamebook_edition_records ON application_data.record USING btree (route, account_id, application_data.gamebook_edition(record_id), (
CASE
    WHEN ((app = 'gamebook'::text) AND (kind = 'page'::text)) THEN (split_part(record_id, '/'::text, 3))::integer
    ELSE NULL::integer
END)) WHERE ((deletion_id IS NULL) AND (app = 'gamebook'::text));


--
-- Name: gamebook_recent_heads; Type: INDEX; Schema: application_data; Owner: -
--

CREATE INDEX gamebook_recent_heads ON application_data.record USING btree (route, account_id, change_no DESC) WHERE ((deletion_id IS NULL) AND (app = 'gamebook'::text) AND (kind = 'head'::text));


--
-- Name: gamebook_selected_options; Type: INDEX; Schema: application_data; Owner: -
--

CREATE INDEX gamebook_selected_options ON application_data.record USING gin (application_data.gamebook_choices(account_id, record_id, value)) WITH (fastupdate=off) WHERE ((deletion_id IS NULL) AND (app = 'gamebook'::text) AND (kind = 'page'::text));


--
-- Name: record_active; Type: INDEX; Schema: application_data; Owner: -
--

CREATE UNIQUE INDEX record_active ON application_data.record USING btree (route, account_id, app, kind, record_id) WHERE (deletion_id IS NULL);


--
-- Name: record_change; Type: INDEX; Schema: application_data; Owner: -
--

CREATE UNIQUE INDEX record_change ON application_data.record USING btree (route, account_id, app, change_no) WHERE (deletion_id IS NULL);


--
-- Name: record_namespace; Type: INDEX; Schema: application_data; Owner: -
--

CREATE INDEX record_namespace ON application_data.record USING btree (route, account_id, active_app);


--
-- Name: record_retained; Type: INDEX; Schema: application_data; Owner: -
--

CREATE UNIQUE INDEX record_retained ON application_data.record USING btree (route, account_id, app, deletion_id, kind, record_id) WHERE (deletion_id IS NOT NULL);


--
-- Name: record record_route_account_id_active_app_fkey; Type: FK CONSTRAINT; Schema: application_data; Owner: -
--

ALTER TABLE ONLY application_data.record
    ADD CONSTRAINT record_route_account_id_active_app_fkey FOREIGN KEY (route, account_id, active_app) REFERENCES application_data.namespace(route, account_id, app) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--


