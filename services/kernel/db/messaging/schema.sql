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
-- Name: messaging; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA messaging;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: conversation; Type: TABLE; Schema: messaging; Owner: -
--

CREATE TABLE messaging.conversation (
    id uuid NOT NULL,
    kind text NOT NULL,
    title text,
    title_author_id uuid,
    group_create_key text,
    owner_account_id uuid,
    direct_first uuid,
    direct_second uuid,
    direct_state text,
    accepted boolean DEFAULT false NOT NULL,
    "position" bigint DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    retired_at timestamp with time zone,
    CONSTRAINT conversation_check CHECK (((group_create_key IS NULL) = (title_author_id IS NULL))),
    CONSTRAINT conversation_check1 CHECK ((((kind = 'group'::text) AND (title IS NOT NULL) AND ((char_length(title) >= 1) AND (char_length(title) <= 120)) AND ((title_author_id IS NOT NULL) OR (title = 'Group conversation'::text)) AND (direct_first IS NULL) AND (direct_second IS NULL) AND (direct_state IS NULL) AND (NOT accepted)) OR ((kind = 'direct'::text) AND (title IS NULL) AND (title_author_id IS NULL) AND (owner_account_id IS NULL) AND (direct_state IS NOT NULL) AND (((direct_first < direct_second) AND (direct_first IS NOT NULL) AND (direct_second IS NOT NULL)) OR ((direct_state = 'closed'::text) AND (direct_first IS NULL) AND (direct_second IS NULL))) AND ((direct_state <> 'open'::text) OR accepted)))),
    CONSTRAINT conversation_direct_state_check CHECK ((direct_state = ANY (ARRAY['pending'::text, 'open'::text, 'closed'::text]))),
    CONSTRAINT conversation_group_create_key_check CHECK (((octet_length(group_create_key) >= 1) AND (octet_length(group_create_key) <= 1020))),
    CONSTRAINT conversation_kind_check CHECK ((kind = ANY (ARRAY['direct'::text, 'group'::text]))),
    CONSTRAINT conversation_position_check CHECK ((("position" >= 0) AND ("position" <= '9007199254740991'::bigint)))
);


--
-- Name: delivery_change; Type: TABLE; Schema: messaging; Owner: -
--

CREATE TABLE messaging.delivery_change (
    account_id uuid NOT NULL,
    "position" bigint NOT NULL,
    kind text NOT NULL,
    conversation_id uuid,
    membership_id uuid,
    message_id uuid,
    CONSTRAINT delivery_change_check CHECK ((((kind = 'conversations'::text) AND (conversation_id IS NULL) AND (membership_id IS NULL) AND (message_id IS NULL)) OR ((kind = 'read'::text) AND (conversation_id IS NOT NULL) AND (membership_id IS NOT NULL) AND (message_id IS NULL)) OR ((kind = 'message'::text) AND (conversation_id IS NOT NULL) AND (membership_id IS NOT NULL) AND (message_id IS NOT NULL)))),
    CONSTRAINT delivery_change_position_check CHECK (("position" > 0))
);


--
-- Name: delivery_head; Type: TABLE; Schema: messaging; Owner: -
--

CREATE TABLE messaging.delivery_head (
    account_id uuid NOT NULL,
    "position" bigint DEFAULT 0 NOT NULL,
    notify boolean DEFAULT false NOT NULL,
    CONSTRAINT delivery_head_position_check CHECK (("position" >= 0))
);


--
-- Name: member; Type: TABLE; Schema: messaging; Owner: -
--

CREATE TABLE messaging.member (
    conversation_id uuid NOT NULL,
    account_id uuid NOT NULL,
    membership_id uuid DEFAULT gen_random_uuid() NOT NULL,
    state text NOT NULL,
    activity_at timestamp with time zone DEFAULT date_trunc('milliseconds'::text, clock_timestamp()) NOT NULL,
    member_since timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    first_position bigint DEFAULT 1 NOT NULL,
    read_position bigint DEFAULT 0 NOT NULL,
    read_message_id uuid,
    own_total bigint DEFAULT 0 NOT NULL,
    own_total_at_read bigint DEFAULT 0 NOT NULL,
    CONSTRAINT member_check CHECK ((read_position >= (first_position - 1))),
    CONSTRAINT member_check1 CHECK (((own_total_at_read >= 0) AND (own_total_at_read <= own_total))),
    CONSTRAINT member_check2 CHECK (((read_message_id IS NULL) = (read_position = (first_position - 1)))),
    CONSTRAINT member_first_position_check CHECK ((first_position > 0)),
    CONSTRAINT member_own_total_check CHECK ((own_total >= 0)),
    CONSTRAINT member_state_check CHECK ((state = ANY (ARRAY['invited'::text, 'active'::text])))
);


--
-- Name: message; Type: TABLE; Schema: messaging; Owner: -
--

CREATE TABLE messaging.message (
    conversation_id uuid NOT NULL,
    "position" bigint NOT NULL,
    id uuid NOT NULL,
    sender_account_id uuid,
    sender_index bigint,
    client_message_id uuid,
    body text,
    created_at timestamp with time zone,
    CONSTRAINT message_check CHECK ((((sender_account_id IS NULL) AND (sender_index IS NULL) AND (client_message_id IS NULL) AND (body IS NULL) AND (created_at IS NULL)) OR ((sender_account_id IS NOT NULL) AND (sender_index IS NOT NULL) AND (sender_index > 0) AND (client_message_id IS NOT NULL) AND (body IS NOT NULL) AND ((octet_length(body) >= 1) AND (octet_length(body) <= 16000)) AND (created_at IS NOT NULL)))),
    CONSTRAINT message_position_check CHECK ((("position" >= 1) AND ("position" <= '9007199254740991'::bigint)))
);


--
-- Name: conversation conversation_direct_first_direct_second_key; Type: CONSTRAINT; Schema: messaging; Owner: -
--

ALTER TABLE ONLY messaging.conversation
    ADD CONSTRAINT conversation_direct_first_direct_second_key UNIQUE (direct_first, direct_second);


--
-- Name: conversation conversation_pkey; Type: CONSTRAINT; Schema: messaging; Owner: -
--

ALTER TABLE ONLY messaging.conversation
    ADD CONSTRAINT conversation_pkey PRIMARY KEY (id);


--
-- Name: conversation conversation_title_author_id_group_create_key_key; Type: CONSTRAINT; Schema: messaging; Owner: -
--

ALTER TABLE ONLY messaging.conversation
    ADD CONSTRAINT conversation_title_author_id_group_create_key_key UNIQUE (title_author_id, group_create_key);


--
-- Name: delivery_change delivery_change_pkey; Type: CONSTRAINT; Schema: messaging; Owner: -
--

ALTER TABLE ONLY messaging.delivery_change
    ADD CONSTRAINT delivery_change_pkey PRIMARY KEY (account_id, "position");


--
-- Name: delivery_head delivery_head_pkey; Type: CONSTRAINT; Schema: messaging; Owner: -
--

ALTER TABLE ONLY messaging.delivery_head
    ADD CONSTRAINT delivery_head_pkey PRIMARY KEY (account_id);


--
-- Name: member member_pkey; Type: CONSTRAINT; Schema: messaging; Owner: -
--

ALTER TABLE ONLY messaging.member
    ADD CONSTRAINT member_pkey PRIMARY KEY (conversation_id, account_id);


--
-- Name: message message_conversation_id_id_key; Type: CONSTRAINT; Schema: messaging; Owner: -
--

ALTER TABLE ONLY messaging.message
    ADD CONSTRAINT message_conversation_id_id_key UNIQUE (conversation_id, id);


--
-- Name: message message_pkey; Type: CONSTRAINT; Schema: messaging; Owner: -
--

ALTER TABLE ONLY messaging.message
    ADD CONSTRAINT message_pkey PRIMARY KEY (conversation_id, "position");


--
-- Name: messaging_conversation_first; Type: INDEX; Schema: messaging; Owner: -
--

CREATE INDEX messaging_conversation_first ON messaging.conversation USING btree (direct_first, id) WHERE (direct_first IS NOT NULL);


--
-- Name: messaging_conversation_owner; Type: INDEX; Schema: messaging; Owner: -
--

CREATE INDEX messaging_conversation_owner ON messaging.conversation USING btree (owner_account_id, id) WHERE (owner_account_id IS NOT NULL);


--
-- Name: messaging_conversation_retired; Type: INDEX; Schema: messaging; Owner: -
--

CREATE INDEX messaging_conversation_retired ON messaging.conversation USING btree (retired_at, id) WHERE (retired_at IS NOT NULL);


--
-- Name: messaging_conversation_second; Type: INDEX; Schema: messaging; Owner: -
--

CREATE INDEX messaging_conversation_second ON messaging.conversation USING btree (direct_second, id) WHERE (direct_second IS NOT NULL);


--
-- Name: messaging_conversation_title_author; Type: INDEX; Schema: messaging; Owner: -
--

CREATE INDEX messaging_conversation_title_author ON messaging.conversation USING btree (title_author_id, id) WHERE (title_author_id IS NOT NULL);


--
-- Name: messaging_member_erasure; Type: INDEX; Schema: messaging; Owner: -
--

CREATE INDEX messaging_member_erasure ON messaging.member USING btree (account_id, conversation_id);


--
-- Name: messaging_member_inbox; Type: INDEX; Schema: messaging; Owner: -
--

CREATE INDEX messaging_member_inbox ON messaging.member USING btree (account_id, activity_at DESC, conversation_id DESC);


--
-- Name: messaging_message_replay; Type: INDEX; Schema: messaging; Owner: -
--

CREATE UNIQUE INDEX messaging_message_replay ON messaging.message USING btree (conversation_id, sender_account_id, client_message_id) WHERE (sender_account_id IS NOT NULL);


--
-- Name: messaging_message_sender_position; Type: INDEX; Schema: messaging; Owner: -
--

CREATE INDEX messaging_message_sender_position ON messaging.message USING btree (sender_account_id, conversation_id, "position") WHERE (sender_account_id IS NOT NULL);


--
-- Name: delivery_change delivery_change_account_id_fkey; Type: FK CONSTRAINT; Schema: messaging; Owner: -
--

ALTER TABLE ONLY messaging.delivery_change
    ADD CONSTRAINT delivery_change_account_id_fkey FOREIGN KEY (account_id) REFERENCES messaging.delivery_head(account_id) ON DELETE CASCADE;


--
-- Name: member member_conversation_id_fkey; Type: FK CONSTRAINT; Schema: messaging; Owner: -
--

ALTER TABLE ONLY messaging.member
    ADD CONSTRAINT member_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES messaging.conversation(id);


--
-- Name: message message_conversation_id_fkey; Type: FK CONSTRAINT; Schema: messaging; Owner: -
--

ALTER TABLE ONLY messaging.message
    ADD CONSTRAINT message_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES messaging.conversation(id);


--
-- PostgreSQL database dump complete
--


