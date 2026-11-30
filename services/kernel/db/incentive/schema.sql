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
-- Name: incentive; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA incentive;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: first_post; Type: TABLE; Schema: incentive; Owner: -
--

CREATE TABLE incentive.first_post (
    account_id uuid NOT NULL,
    source_event_id uuid NOT NULL,
    post_id uuid NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    policy_version smallint NOT NULL,
    source_partition integer NOT NULL,
    source_epoch bigint NOT NULL,
    source_position bigint NOT NULL,
    withdrawal_event_id uuid,
    CONSTRAINT first_post_policy_version_check CHECK ((policy_version = 1)),
    CONSTRAINT first_post_source_epoch_check CHECK (((source_epoch >= 1) AND (source_epoch <= '9007199254740991'::bigint))),
    CONSTRAINT first_post_source_partition_check CHECK (((source_partition >= 0) AND (source_partition < 4096))),
    CONSTRAINT first_post_source_position_check CHECK ((source_position > 0))
);


--
-- Name: first_post_action; Type: TABLE; Schema: incentive; Owner: -
--

CREATE TABLE incentive.first_post_action (
    account_id uuid NOT NULL,
    kind text NOT NULL,
    action_id uuid NOT NULL,
    status text,
    owner_receipt_id text,
    reason text,
    CONSTRAINT first_post_action_check CHECK (
CASE status
    WHEN 'succeeded'::text THEN ((owner_receipt_id IS NOT NULL) AND (reason IS NULL))
    WHEN 'refused'::text THEN (NOT (reason IS DISTINCT FROM 'not_eligible'::text))
    ELSE ((status IS NULL) AND (owner_receipt_id IS NULL) AND (reason IS NULL))
END),
    CONSTRAINT first_post_action_kind_check CHECK ((kind = ANY (ARRAY['xp'::text, 'achievement'::text, 'test_credit'::text]))),
    CONSTRAINT first_post_action_owner_receipt_id_check CHECK (((owner_receipt_id IS NULL) OR ((length(owner_receipt_id) >= 1) AND (length(owner_receipt_id) <= 512))))
);


--
-- Name: scope_check_in; Type: TABLE; Schema: incentive; Owner: -
--

CREATE TABLE incentive.scope_check_in (
    account_id uuid NOT NULL,
    scope_id uuid NOT NULL,
    day date NOT NULL
);


--
-- Name: first_post_action first_post_action_action_id_key; Type: CONSTRAINT; Schema: incentive; Owner: -
--

ALTER TABLE ONLY incentive.first_post_action
    ADD CONSTRAINT first_post_action_action_id_key UNIQUE (action_id);


--
-- Name: first_post_action first_post_action_pkey; Type: CONSTRAINT; Schema: incentive; Owner: -
--

ALTER TABLE ONLY incentive.first_post_action
    ADD CONSTRAINT first_post_action_pkey PRIMARY KEY (account_id, kind);


--
-- Name: first_post first_post_pkey; Type: CONSTRAINT; Schema: incentive; Owner: -
--

ALTER TABLE ONLY incentive.first_post
    ADD CONSTRAINT first_post_pkey PRIMARY KEY (account_id);


--
-- Name: first_post first_post_source_event_id_key; Type: CONSTRAINT; Schema: incentive; Owner: -
--

ALTER TABLE ONLY incentive.first_post
    ADD CONSTRAINT first_post_source_event_id_key UNIQUE (source_event_id);


--
-- Name: scope_check_in scope_check_in_pkey; Type: CONSTRAINT; Schema: incentive; Owner: -
--

ALTER TABLE ONLY incentive.scope_check_in
    ADD CONSTRAINT scope_check_in_pkey PRIMARY KEY (account_id, scope_id);


--
-- Name: first_post_action first_post_action_account_id_fkey; Type: FK CONSTRAINT; Schema: incentive; Owner: -
--

ALTER TABLE ONLY incentive.first_post_action
    ADD CONSTRAINT first_post_action_account_id_fkey FOREIGN KEY (account_id) REFERENCES incentive.first_post(account_id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--


