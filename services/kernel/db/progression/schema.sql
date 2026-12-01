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
-- Name: progression; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA progression;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: check_in_xp_correction; Type: TABLE; Schema: progression; Owner: -
--

CREATE TABLE progression.check_in_xp_correction (
    account_id uuid NOT NULL,
    scope_id uuid NOT NULL,
    grant_entry_id uuid NOT NULL,
    action_id uuid NOT NULL,
    reason text NOT NULL,
    xp_delta smallint NOT NULL,
    recorded_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT check_in_xp_correction_reason_check CHECK ((reason = ANY (ARRAY['source_withdrawn'::text, 'eligibility_corrected'::text]))),
    CONSTRAINT check_in_xp_correction_scope_id_check CHECK ((scope_id <> '00000000-0000-0000-0000-000000000000'::uuid)),
    CONSTRAINT check_in_xp_correction_xp_delta_check CHECK ((xp_delta = '-25'::integer))
);


--
-- Name: check_in_xp_entry; Type: TABLE; Schema: progression; Owner: -
--

CREATE TABLE progression.check_in_xp_entry (
    account_id uuid NOT NULL,
    scope_id uuid NOT NULL,
    day date NOT NULL,
    version smallint NOT NULL,
    entry_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    candidate_id uuid NOT NULL,
    adoption_revision integer NOT NULL,
    xp_delta smallint NOT NULL,
    CONSTRAINT check_in_xp_entry_adoption_revision_check CHECK ((adoption_revision > 0)),
    CONSTRAINT check_in_xp_entry_version_check CHECK ((version = 1)),
    CONSTRAINT check_in_xp_entry_xp_delta_check CHECK ((xp_delta = 25))
);


--
-- Name: check_in_xp_total; Type: TABLE; Schema: progression; Owner: -
--

CREATE TABLE progression.check_in_xp_total (
    account_id uuid NOT NULL,
    scope_id uuid NOT NULL,
    total_xp bigint NOT NULL,
    CONSTRAINT check_in_xp_total_total_xp_check CHECK (((total_xp >= 0) AND (total_xp <= '9007199254740900'::bigint) AND ((total_xp % (25)::bigint) = 0)))
);


--
-- Name: xp_entry; Type: TABLE; Schema: progression; Owner: -
--

CREATE TABLE progression.xp_entry (
    account_id uuid NOT NULL,
    track text NOT NULL,
    version smallint NOT NULL,
    kind text NOT NULL,
    entry_id uuid NOT NULL,
    action_id uuid NOT NULL,
    source_event_id text,
    xp_delta integer NOT NULL,
    reverses_entry_id uuid,
    reverses_kind text GENERATED ALWAYS AS (
CASE
    WHEN (kind = 'correction'::text) THEN 'first_post'::text
    ELSE NULL::text
END) STORED,
    correction_reason text,
    recorded_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT xp_entry_check CHECK ((((kind = 'first_post'::text) AND (xp_delta = 100) AND (source_event_id IS NOT NULL) AND (reverses_entry_id IS NULL) AND (correction_reason IS NULL)) OR ((kind = 'correction'::text) AND (xp_delta = '-100'::integer) AND (source_event_id IS NULL) AND (reverses_entry_id IS NOT NULL) AND (correction_reason IS NOT NULL) AND (correction_reason = ANY (ARRAY['source_withdrawn'::text, 'eligibility_corrected'::text]))))),
    CONSTRAINT xp_entry_source_event_id_check CHECK (((octet_length(source_event_id) >= 1) AND (octet_length(source_event_id) <= 128))),
    CONSTRAINT xp_entry_track_check CHECK ((track = 'contribution'::text)),
    CONSTRAINT xp_entry_version_check CHECK ((version = 1))
);


--
-- Name: check_in_xp_correction check_in_xp_correction_action_id_key; Type: CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.check_in_xp_correction
    ADD CONSTRAINT check_in_xp_correction_action_id_key UNIQUE (action_id);


--
-- Name: check_in_xp_correction check_in_xp_correction_pkey; Type: CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.check_in_xp_correction
    ADD CONSTRAINT check_in_xp_correction_pkey PRIMARY KEY (grant_entry_id);


--
-- Name: check_in_xp_entry check_in_xp_entry_account_id_scope_id_subject_id_candidate__key; Type: CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.check_in_xp_entry
    ADD CONSTRAINT check_in_xp_entry_account_id_scope_id_subject_id_candidate__key UNIQUE (account_id, scope_id, subject_id, candidate_id);


--
-- Name: check_in_xp_entry check_in_xp_entry_entry_id_key; Type: CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.check_in_xp_entry
    ADD CONSTRAINT check_in_xp_entry_entry_id_key UNIQUE (entry_id);


--
-- Name: check_in_xp_entry check_in_xp_entry_pkey; Type: CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.check_in_xp_entry
    ADD CONSTRAINT check_in_xp_entry_pkey PRIMARY KEY (account_id, scope_id, day);


--
-- Name: check_in_xp_entry check_in_xp_entry_scope_entry_key; Type: CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.check_in_xp_entry
    ADD CONSTRAINT check_in_xp_entry_scope_entry_key UNIQUE (account_id, scope_id, entry_id);


--
-- Name: check_in_xp_total check_in_xp_total_pkey; Type: CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.check_in_xp_total
    ADD CONSTRAINT check_in_xp_total_pkey PRIMARY KEY (account_id, scope_id);


--
-- Name: xp_entry xp_entry_account_id_track_version_kind_entry_id_key; Type: CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.xp_entry
    ADD CONSTRAINT xp_entry_account_id_track_version_kind_entry_id_key UNIQUE (account_id, track, version, kind, entry_id);


--
-- Name: xp_entry xp_entry_action_id_key; Type: CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.xp_entry
    ADD CONSTRAINT xp_entry_action_id_key UNIQUE (action_id);


--
-- Name: xp_entry xp_entry_entry_id_key; Type: CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.xp_entry
    ADD CONSTRAINT xp_entry_entry_id_key UNIQUE (entry_id);


--
-- Name: xp_entry xp_entry_pkey; Type: CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.xp_entry
    ADD CONSTRAINT xp_entry_pkey PRIMARY KEY (account_id, track, version, kind);


--
-- Name: xp_entry xp_entry_source_event_id_key; Type: CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.xp_entry
    ADD CONSTRAINT xp_entry_source_event_id_key UNIQUE (source_event_id);


--
-- Name: check_in_xp_correction_scope_recent_idx; Type: INDEX; Schema: progression; Owner: -
--

CREATE INDEX check_in_xp_correction_scope_recent_idx ON progression.check_in_xp_correction USING btree (account_id, scope_id, recorded_at DESC, grant_entry_id DESC);


--
-- Name: check_in_xp_correction check_in_xp_correction_award_fkey; Type: FK CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.check_in_xp_correction
    ADD CONSTRAINT check_in_xp_correction_award_fkey FOREIGN KEY (account_id, scope_id, grant_entry_id) REFERENCES progression.check_in_xp_entry(account_id, scope_id, entry_id) ON DELETE CASCADE;


--
-- Name: xp_entry xp_entry_account_id_track_version_reverses_kind_reverses_e_fkey; Type: FK CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.xp_entry
    ADD CONSTRAINT xp_entry_account_id_track_version_reverses_kind_reverses_e_fkey FOREIGN KEY (account_id, track, version, reverses_kind, reverses_entry_id) REFERENCES progression.xp_entry(account_id, track, version, kind, entry_id);


--
-- PostgreSQL database dump complete
--


