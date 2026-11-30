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
-- Name: achievement; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA achievement;


--
-- Name: purge_account_page(uuid); Type: FUNCTION; Schema: achievement; Owner: -
--

CREATE FUNCTION achievement.purge_account_page(target_account uuid) RETURNS TABLE(status text, changed integer)
    LANGUAGE plpgsql
    AS $$
DECLARE
  account_route integer := get_byte(uuid_send(target_account), 10) * 256 + get_byte(uuid_send(target_account), 11);
  page_limit CONSTANT integer := 50;
  current_phase text;
  next_phase text;
  removed integer;
BEGIN
  PERFORM 1 FROM access.erasure e JOIN access.account a USING (route, account_id)
  WHERE e.route = account_route AND e.account_id = target_account
    AND a.state = 'deleted' AND a.authn_fenced
  FOR UPDATE OF e;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM achievement.erasure_progress p WHERE p.account_id = target_account)
    AND NOT EXISTS (SELECT 1 FROM achievement.account a WHERE a.account_id = target_account)
    AND NOT EXISTS (SELECT 1 FROM achievement.correction c WHERE c.operator_id = target_account)
  THEN
    RETURN QUERY SELECT 'complete'::text, 0;
    RETURN;
  END IF;

  INSERT INTO achievement.erasure_progress(account_id) VALUES (target_account)
  ON CONFLICT (account_id) DO NOTHING;

  SELECT p.phase INTO STRICT current_phase
  FROM achievement.erasure_progress p WHERE p.account_id = target_account FOR UPDATE;

  IF current_phase = 'verify' THEN
    -- Every recipient row has a foreign-key path to this anchor. A separate role
    -- probe covers corrections on surviving accounts, including operator-only accounts.
    IF EXISTS (SELECT 1 FROM achievement.account a WHERE a.account_id = target_account)
      OR EXISTS (SELECT 1 FROM achievement.correction c WHERE c.operator_id = target_account)
    THEN
      RAISE EXCEPTION 'Achievement erasure found residual account data after cleanup';
    END IF;
    DELETE FROM achievement.erasure_progress p WHERE p.account_id = target_account;
    RETURN QUERY SELECT 'complete'::text, 0;
    RETURN;
  END IF;

  CASE current_phase
    WHEN 'recipient-corrections' THEN
      next_phase := 'proof';
      DELETE FROM achievement.correction c USING (
        SELECT account_id, key, sequence FROM achievement.correction
        WHERE account_id = target_account ORDER BY key, sequence LIMIT page_limit FOR UPDATE
      ) page
      WHERE (c.account_id, c.key, c.sequence) = (page.account_id, page.key, page.sequence);
    WHEN 'proof' THEN
      next_phase := 'awards';
      DELETE FROM achievement.proof p USING (
        SELECT account_id, key, source, source_id FROM achievement.proof
        WHERE account_id = target_account ORDER BY key, source, source_id LIMIT page_limit FOR UPDATE
      ) page
      WHERE (p.account_id, p.key, p.source, p.source_id) = (page.account_id, page.key, page.source, page.source_id);
    WHEN 'awards' THEN
      next_phase := 'evidence';
      DELETE FROM achievement.award a USING (
        SELECT account_id, key FROM achievement.award
        WHERE account_id = target_account ORDER BY key LIMIT page_limit FOR UPDATE
      ) page
      WHERE (a.account_id, a.key) = (page.account_id, page.key);
    WHEN 'evidence' THEN
      next_phase := 'account';
      DELETE FROM achievement.evidence e USING (
        SELECT account_id, source, source_id FROM achievement.evidence
        WHERE account_id = target_account ORDER BY source, source_id LIMIT page_limit FOR UPDATE
      ) page
      WHERE (e.account_id, e.source, e.source_id) = (page.account_id, page.source, page.source_id);
    WHEN 'account' THEN
      next_phase := 'operator-corrections';
      DELETE FROM achievement.account a WHERE a.account_id = target_account;
    WHEN 'operator-corrections' THEN
      next_phase := 'verify';
      UPDATE achievement.correction c
      SET operator_id = NULL, request_id = NULL, reason = 'Correction note removed.'
      FROM (
        SELECT account_id, key, sequence FROM achievement.correction
        WHERE operator_id = target_account ORDER BY account_id, key, sequence LIMIT page_limit FOR UPDATE
      ) page
      WHERE (c.account_id, c.key, c.sequence) = (page.account_id, page.key, page.sequence);
  END CASE;
  GET DIAGNOSTICS removed = ROW_COUNT;

  UPDATE achievement.erasure_progress p
  SET phase = CASE WHEN removed < page_limit THEN next_phase ELSE current_phase END
  WHERE p.account_id = target_account;
  RETURN QUERY SELECT 'pending'::text, removed;
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: account; Type: TABLE; Schema: achievement; Owner: -
--

CREATE TABLE achievement.account (
    account_id uuid NOT NULL
);


--
-- Name: award; Type: TABLE; Schema: achievement; Owner: -
--

CREATE TABLE achievement.award (
    account_id uuid NOT NULL,
    key text NOT NULL,
    version integer NOT NULL,
    trigger_source text NOT NULL,
    trigger_id uuid NOT NULL,
    earned_at timestamp with time zone NOT NULL,
    profile_safe boolean NOT NULL,
    revoked boolean DEFAULT false NOT NULL,
    show_profile boolean DEFAULT false NOT NULL,
    show_inbox boolean DEFAULT false NOT NULL
);


--
-- Name: correction; Type: TABLE; Schema: achievement; Owner: -
--

CREATE TABLE achievement.correction (
    account_id uuid NOT NULL,
    key text NOT NULL,
    sequence integer NOT NULL,
    request_id uuid,
    operator_id uuid,
    revoked boolean NOT NULL,
    reason text NOT NULL,
    occurred_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT correction_operator_custody CHECK ((((operator_id IS NULL) = (request_id IS NULL)) AND ((operator_id IS NOT NULL) OR (reason = 'Correction note removed.'::text)))),
    CONSTRAINT correction_reason_check CHECK (((char_length(reason) >= 1) AND (char_length(reason) <= 500))),
    CONSTRAINT correction_sequence_check CHECK ((sequence > 0))
);


--
-- Name: definition; Type: TABLE; Schema: achievement; Owner: -
--

CREATE TABLE achievement.definition (
    key text NOT NULL,
    version integer NOT NULL,
    title text NOT NULL,
    description text NOT NULL,
    hidden boolean NOT NULL,
    profile_eligible boolean NOT NULL,
    inbox_eligible boolean NOT NULL,
    approved_posts smallint NOT NULL,
    adopted_corrections smallint NOT NULL,
    state text DEFAULT 'draft'::text NOT NULL,
    starts_on date,
    ends_on date,
    CONSTRAINT definition_active_dates_check CHECK ((((starts_on IS NULL) AND (ends_on IS NULL)) OR ((starts_on IS NOT NULL) AND (ends_on IS NOT NULL) AND (starts_on >= '0001-01-01'::date) AND (starts_on <= ends_on) AND (ends_on <= '9999-12-31'::date)))),
    CONSTRAINT definition_adopted_corrections_check CHECK (((adopted_corrections >= 0) AND (adopted_corrections <= 100))),
    CONSTRAINT definition_approved_posts_check CHECK (((approved_posts >= 0) AND (approved_posts <= 100))),
    CONSTRAINT definition_check CHECK (((approved_posts + adopted_corrections) > 0)),
    CONSTRAINT definition_check1 CHECK (((NOT hidden) OR ((NOT profile_eligible) AND (NOT inbox_eligible)))),
    CONSTRAINT definition_description_check CHECK (((char_length(description) >= 1) AND (char_length(description) <= 500))),
    CONSTRAINT definition_key_check CHECK ((key ~ '^[a-z][a-z0-9-]{0,47}$'::text)),
    CONSTRAINT definition_state_check CHECK ((state = ANY (ARRAY['draft'::text, 'published'::text, 'retired'::text]))),
    CONSTRAINT definition_title_check CHECK (((char_length(title) >= 1) AND (char_length(title) <= 100))),
    CONSTRAINT definition_version_check CHECK ((version > 0))
);


--
-- Name: erasure_progress; Type: TABLE; Schema: achievement; Owner: -
--

CREATE TABLE achievement.erasure_progress (
    account_id uuid NOT NULL,
    phase text DEFAULT 'recipient-corrections'::text NOT NULL,
    CONSTRAINT erasure_progress_phase_check CHECK ((phase = ANY (ARRAY['recipient-corrections'::text, 'proof'::text, 'awards'::text, 'evidence'::text, 'account'::text, 'operator-corrections'::text, 'verify'::text])))
);


--
-- Name: evidence; Type: TABLE; Schema: achievement; Owner: -
--

CREATE TABLE achievement.evidence (
    account_id uuid NOT NULL,
    source text NOT NULL,
    source_id uuid NOT NULL,
    event_id uuid NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    profile_safe boolean NOT NULL,
    publication_epoch integer,
    publication_position bigint,
    CONSTRAINT evidence_content_publication CHECK ((((publication_epoch IS NULL) AND (publication_position IS NULL)) OR ((source = 'approved-post'::text) AND profile_safe AND (publication_epoch IS NOT NULL) AND (publication_position IS NOT NULL) AND (publication_epoch > 0) AND (publication_position > 0)))),
    CONSTRAINT evidence_source_check CHECK ((source = ANY (ARRAY['approved-post'::text, 'adopted-catalogue-correction'::text])))
);


--
-- Name: program; Type: TABLE; Schema: achievement; Owner: -
--

CREATE TABLE achievement.program (
    singleton boolean DEFAULT true NOT NULL,
    CONSTRAINT program_singleton_check CHECK (singleton)
);


--
-- Name: proof; Type: TABLE; Schema: achievement; Owner: -
--

CREATE TABLE achievement.proof (
    account_id uuid NOT NULL,
    key text NOT NULL,
    source text NOT NULL,
    source_id uuid NOT NULL
);


--
-- Name: account account_pkey; Type: CONSTRAINT; Schema: achievement; Owner: -
--

ALTER TABLE ONLY achievement.account
    ADD CONSTRAINT account_pkey PRIMARY KEY (account_id);


--
-- Name: award award_pkey; Type: CONSTRAINT; Schema: achievement; Owner: -
--

ALTER TABLE ONLY achievement.award
    ADD CONSTRAINT award_pkey PRIMARY KEY (account_id, key);


--
-- Name: correction correction_account_id_key_request_id_key; Type: CONSTRAINT; Schema: achievement; Owner: -
--

ALTER TABLE ONLY achievement.correction
    ADD CONSTRAINT correction_account_id_key_request_id_key UNIQUE (account_id, key, request_id);


--
-- Name: correction correction_pkey; Type: CONSTRAINT; Schema: achievement; Owner: -
--

ALTER TABLE ONLY achievement.correction
    ADD CONSTRAINT correction_pkey PRIMARY KEY (account_id, key, sequence);


--
-- Name: definition definition_pkey; Type: CONSTRAINT; Schema: achievement; Owner: -
--

ALTER TABLE ONLY achievement.definition
    ADD CONSTRAINT definition_pkey PRIMARY KEY (key, version);


--
-- Name: erasure_progress erasure_progress_pkey; Type: CONSTRAINT; Schema: achievement; Owner: -
--

ALTER TABLE ONLY achievement.erasure_progress
    ADD CONSTRAINT erasure_progress_pkey PRIMARY KEY (account_id);


--
-- Name: evidence evidence_pkey; Type: CONSTRAINT; Schema: achievement; Owner: -
--

ALTER TABLE ONLY achievement.evidence
    ADD CONSTRAINT evidence_pkey PRIMARY KEY (account_id, source, source_id);


--
-- Name: program program_pkey; Type: CONSTRAINT; Schema: achievement; Owner: -
--

ALTER TABLE ONLY achievement.program
    ADD CONSTRAINT program_pkey PRIMARY KEY (singleton);


--
-- Name: proof proof_pkey; Type: CONSTRAINT; Schema: achievement; Owner: -
--

ALTER TABLE ONLY achievement.proof
    ADD CONSTRAINT proof_pkey PRIMARY KEY (account_id, key, source, source_id);


--
-- Name: achievement_award_inbox; Type: INDEX; Schema: achievement; Owner: -
--

CREATE INDEX achievement_award_inbox ON achievement.award USING btree (account_id, earned_at DESC, key) WHERE (show_inbox AND (NOT revoked));


--
-- Name: achievement_award_profile; Type: INDEX; Schema: achievement; Owner: -
--

CREATE INDEX achievement_award_profile ON achievement.award USING btree (account_id, key) WHERE (show_profile AND (NOT revoked) AND profile_safe);


--
-- Name: achievement_award_trigger; Type: INDEX; Schema: achievement; Owner: -
--

CREATE INDEX achievement_award_trigger ON achievement.award USING btree (account_id, trigger_source, trigger_id);


--
-- Name: achievement_correction_operator; Type: INDEX; Schema: achievement; Owner: -
--

CREATE INDEX achievement_correction_operator ON achievement.correction USING btree (operator_id, account_id, key, sequence) WHERE (operator_id IS NOT NULL);


--
-- Name: achievement_definition_effective; Type: INDEX; Schema: achievement; Owner: -
--

CREATE INDEX achievement_definition_effective ON achievement.definition USING btree (key, version DESC) WHERE (state <> 'draft'::text);


--
-- Name: achievement_definition_published; Type: INDEX; Schema: achievement; Owner: -
--

CREATE UNIQUE INDEX achievement_definition_published ON achievement.definition USING btree (key) WHERE (state = 'published'::text);


--
-- Name: achievement_evidence_prefix; Type: INDEX; Schema: achievement; Owner: -
--

CREATE INDEX achievement_evidence_prefix ON achievement.evidence USING btree (account_id, source, occurred_at, source_id);


--
-- Name: award award_account_id_fkey; Type: FK CONSTRAINT; Schema: achievement; Owner: -
--

ALTER TABLE ONLY achievement.award
    ADD CONSTRAINT award_account_id_fkey FOREIGN KEY (account_id) REFERENCES achievement.account(account_id);


--
-- Name: award award_account_id_trigger_source_trigger_id_fkey; Type: FK CONSTRAINT; Schema: achievement; Owner: -
--

ALTER TABLE ONLY achievement.award
    ADD CONSTRAINT award_account_id_trigger_source_trigger_id_fkey FOREIGN KEY (account_id, trigger_source, trigger_id) REFERENCES achievement.evidence(account_id, source, source_id);


--
-- Name: award award_key_version_fkey; Type: FK CONSTRAINT; Schema: achievement; Owner: -
--

ALTER TABLE ONLY achievement.award
    ADD CONSTRAINT award_key_version_fkey FOREIGN KEY (key, version) REFERENCES achievement.definition(key, version);


--
-- Name: correction correction_account_id_key_fkey; Type: FK CONSTRAINT; Schema: achievement; Owner: -
--

ALTER TABLE ONLY achievement.correction
    ADD CONSTRAINT correction_account_id_key_fkey FOREIGN KEY (account_id, key) REFERENCES achievement.award(account_id, key);


--
-- Name: evidence evidence_account_id_fkey; Type: FK CONSTRAINT; Schema: achievement; Owner: -
--

ALTER TABLE ONLY achievement.evidence
    ADD CONSTRAINT evidence_account_id_fkey FOREIGN KEY (account_id) REFERENCES achievement.account(account_id);


--
-- Name: proof proof_account_id_key_fkey; Type: FK CONSTRAINT; Schema: achievement; Owner: -
--

ALTER TABLE ONLY achievement.proof
    ADD CONSTRAINT proof_account_id_key_fkey FOREIGN KEY (account_id, key) REFERENCES achievement.award(account_id, key);


--
-- Name: proof proof_account_id_source_source_id_fkey; Type: FK CONSTRAINT; Schema: achievement; Owner: -
--

ALTER TABLE ONLY achievement.proof
    ADD CONSTRAINT proof_account_id_source_source_id_fkey FOREIGN KEY (account_id, source, source_id) REFERENCES achievement.evidence(account_id, source, source_id);


--
-- PostgreSQL database dump complete
--


