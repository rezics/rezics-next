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
-- Name: openings; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA openings;


--
-- Name: retain_closed_intent(); Type: FUNCTION; Schema: openings; Owner: -
--

CREATE FUNCTION openings.retain_closed_intent() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    INSERT INTO openings.retained_intent (route,venue_id,account_id,host_id,intent_id,request)
    VALUES (OLD.route,OLD.venue_id,OLD.account_id,OLD.host_id,OLD.intent_id,to_jsonb(OLD));
    RETURN NEW;
END $$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: activation; Type: TABLE; Schema: openings; Owner: -
--

CREATE TABLE openings.activation (
    route integer DEFAULT 0 NOT NULL,
    venue_id uuid NOT NULL,
    round_id uuid NOT NULL,
    host_id uuid NOT NULL,
    resource text NOT NULL,
    slot int8range NOT NULL,
    CONSTRAINT activation_route_check CHECK ((route = 0))
);


--
-- Name: attempt; Type: TABLE; Schema: openings; Owner: -
--

CREATE TABLE openings.attempt (
    route integer DEFAULT 0 NOT NULL,
    venue_id uuid NOT NULL,
    round_id uuid NOT NULL,
    status text NOT NULL,
    snapshot jsonb NOT NULL,
    slot int8range,
    resolved_at bigint,
    CONSTRAINT attempt_check CHECK (((slot IS NULL) = (status = 'released'::text))),
    CONSTRAINT attempt_check1 CHECK (((resolved_at IS NOT NULL) = (status = ANY (ARRAY['cancelled'::text, 'fulfilled'::text])))),
    CONSTRAINT attempt_route_check CHECK ((route = 0)),
    CONSTRAINT attempt_status_check CHECK ((status = ANY (ARRAY['released'::text, 'booked'::text, 'cancelled'::text, 'fulfilled'::text])))
);


--
-- Name: evaluation_schedule; Type: TABLE; Schema: openings; Owner: -
--

CREATE TABLE openings.evaluation_schedule (
    route integer NOT NULL,
    claimed_at timestamp with time zone NOT NULL,
    CONSTRAINT evaluation_schedule_route_check CHECK ((route = 0))
);


--
-- Name: intent; Type: TABLE; Schema: openings; Owner: -
--

CREATE TABLE openings.intent (
    route integer DEFAULT 0 NOT NULL,
    venue_id uuid NOT NULL,
    host_id uuid NOT NULL,
    account_id uuid NOT NULL,
    member boolean DEFAULT true NOT NULL,
    intent_id uuid,
    preferences jsonb,
    submitted_at bigint,
    excluded bigint[] DEFAULT '{}'::bigint[] NOT NULL,
    available uuid[],
    invited uuid,
    accepted boolean,
    booking uuid,
    CONSTRAINT intent_available_check CHECK ((cardinality(available) <= 16)),
    CONSTRAINT intent_check CHECK ((((intent_id IS NULL) = (preferences IS NULL)) AND ((intent_id IS NULL) = (submitted_at IS NULL)))),
    CONSTRAINT intent_check1 CHECK (((accepted IS NULL) OR (invited IS NOT NULL))),
    CONSTRAINT intent_check2 CHECK (((booking IS NULL) OR (intent_id IS NOT NULL))),
    CONSTRAINT intent_excluded_check CHECK ((cardinality(excluded) <= 16)),
    CONSTRAINT intent_route_check CHECK ((route = 0))
);


--
-- Name: notice; Type: TABLE; Schema: openings; Owner: -
--

CREATE TABLE openings.notice (
    route integer DEFAULT 0 NOT NULL,
    venue_id uuid NOT NULL,
    host_id uuid NOT NULL,
    account_id uuid NOT NULL,
    slot text NOT NULL,
    round_id uuid NOT NULL,
    notice_id uuid NOT NULL,
    kind text NOT NULL,
    created_at bigint NOT NULL,
    CONSTRAINT notice_check CHECK ((((slot = 'participant'::text) AND (kind = ANY (ARRAY['poll'::text, 'confirm'::text, 'released'::text]))) OR ((slot = 'booking'::text) AND (kind = ANY (ARRAY['booked'::text, 'cancelled'::text, 'fulfilled'::text]))) OR ((slot = 'host'::text) AND (kind = 'ready'::text) AND (account_id = host_id)))),
    CONSTRAINT notice_route_check CHECK ((route = 0))
);


--
-- Name: retained_intent; Type: TABLE; Schema: openings; Owner: -
--

CREATE TABLE openings.retained_intent (
    route integer NOT NULL,
    venue_id uuid NOT NULL,
    account_id uuid NOT NULL,
    host_id uuid NOT NULL,
    intent_id uuid NOT NULL,
    request jsonb NOT NULL,
    retained_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT retained_intent_route_check CHECK ((route = 0))
);


--
-- Name: seat; Type: TABLE; Schema: openings; Owner: -
--

CREATE TABLE openings.seat (
    route integer DEFAULT 0 NOT NULL,
    venue_id uuid NOT NULL,
    round_id uuid NOT NULL,
    host_id uuid NOT NULL,
    account_id uuid NOT NULL,
    activity_id uuid NOT NULL,
    seats integer NOT NULL,
    unit_price bigint NOT NULL,
    slot int8range NOT NULL,
    cancelled boolean DEFAULT false NOT NULL,
    CONSTRAINT seat_route_check CHECK ((route = 0)),
    CONSTRAINT seat_seats_check CHECK ((seats > 0)),
    CONSTRAINT seat_unit_price_check CHECK (((unit_price >= 0) AND (unit_price <= 1000000000)))
);


--
-- Name: standing; Type: TABLE; Schema: openings; Owner: -
--

CREATE TABLE openings.standing (
    route integer DEFAULT 0 NOT NULL,
    account_id uuid NOT NULL,
    id uuid NOT NULL,
    deleted_at timestamp with time zone,
    revision integer DEFAULT 1 NOT NULL,
    subject_id uuid NOT NULL,
    region_key text NOT NULL COLLATE pg_catalog."C",
    version_key text NOT NULL COLLATE pg_catalog."C",
    preferences jsonb NOT NULL,
    CONSTRAINT standing_revision_check CHECK ((revision > 0)),
    CONSTRAINT standing_route_check CHECK ((route = 0))
);


--
-- Name: standing_offer; Type: TABLE; Schema: openings; Owner: -
--

CREATE TABLE openings.standing_offer (
    route integer DEFAULT 0 NOT NULL,
    venue_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    region_key text NOT NULL COLLATE pg_catalog."C",
    version_key text NOT NULL COLLATE pg_catalog."C",
    CONSTRAINT standing_offer_route_check CHECK ((route = 0))
);


--
-- Name: subject; Type: TABLE; Schema: openings; Owner: -
--

CREATE TABLE openings.subject (
    route integer DEFAULT 0 NOT NULL,
    venue_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    CONSTRAINT subject_route_check CHECK ((route = 0))
);


--
-- Name: venue; Type: TABLE; Schema: openings; Owner: -
--

CREATE TABLE openings.venue (
    route integer DEFAULT 0 NOT NULL,
    id uuid NOT NULL,
    owner_id uuid,
    version integer DEFAULT 1 NOT NULL,
    listed boolean NOT NULL,
    retired boolean DEFAULT false NOT NULL,
    definition jsonb NOT NULL,
    current_round jsonb,
    evaluate_at bigint,
    CONSTRAINT venue_route_check CHECK ((route = 0)),
    CONSTRAINT venue_version_check CHECK ((version > 0))
);


--
-- Name: activation activation_host_id_resource_slot_excl; Type: CONSTRAINT; Schema: openings; Owner: -
--

ALTER TABLE ONLY openings.activation
    ADD CONSTRAINT activation_host_id_resource_slot_excl EXCLUDE USING gist (host_id WITH =, resource WITH =, slot WITH &&);


--
-- Name: activation activation_pkey; Type: CONSTRAINT; Schema: openings; Owner: -
--

ALTER TABLE ONLY openings.activation
    ADD CONSTRAINT activation_pkey PRIMARY KEY (route, venue_id, round_id, resource);


--
-- Name: attempt attempt_pkey; Type: CONSTRAINT; Schema: openings; Owner: -
--

ALTER TABLE ONLY openings.attempt
    ADD CONSTRAINT attempt_pkey PRIMARY KEY (route, venue_id, round_id);


--
-- Name: attempt attempt_venue_id_slot_excl; Type: CONSTRAINT; Schema: openings; Owner: -
--

ALTER TABLE ONLY openings.attempt
    ADD CONSTRAINT attempt_venue_id_slot_excl EXCLUDE USING gist (venue_id WITH =, slot WITH &&) WHERE ((status = ANY (ARRAY['booked'::text, 'fulfilled'::text])));


--
-- Name: evaluation_schedule evaluation_schedule_pkey; Type: CONSTRAINT; Schema: openings; Owner: -
--

ALTER TABLE ONLY openings.evaluation_schedule
    ADD CONSTRAINT evaluation_schedule_pkey PRIMARY KEY (route);


--
-- Name: intent intent_pkey; Type: CONSTRAINT; Schema: openings; Owner: -
--

ALTER TABLE ONLY openings.intent
    ADD CONSTRAINT intent_pkey PRIMARY KEY (route, venue_id, account_id);


--
-- Name: notice notice_pkey; Type: CONSTRAINT; Schema: openings; Owner: -
--

ALTER TABLE ONLY openings.notice
    ADD CONSTRAINT notice_pkey PRIMARY KEY (route, venue_id, account_id, slot);


--
-- Name: retained_intent retained_intent_pkey; Type: CONSTRAINT; Schema: openings; Owner: -
--

ALTER TABLE ONLY openings.retained_intent
    ADD CONSTRAINT retained_intent_pkey PRIMARY KEY (route, venue_id, account_id, intent_id);


--
-- Name: seat seat_account_id_slot_excl; Type: CONSTRAINT; Schema: openings; Owner: -
--

ALTER TABLE ONLY openings.seat
    ADD CONSTRAINT seat_account_id_slot_excl EXCLUDE USING gist (account_id WITH =, slot WITH &&) WHERE ((NOT cancelled));


--
-- Name: seat seat_pkey; Type: CONSTRAINT; Schema: openings; Owner: -
--

ALTER TABLE ONLY openings.seat
    ADD CONSTRAINT seat_pkey PRIMARY KEY (route, venue_id, round_id, account_id);


--
-- Name: standing_offer standing_offer_pkey; Type: CONSTRAINT; Schema: openings; Owner: -
--

ALTER TABLE ONLY openings.standing_offer
    ADD CONSTRAINT standing_offer_pkey PRIMARY KEY (route, venue_id, subject_id, region_key, version_key);


--
-- Name: standing standing_pkey; Type: CONSTRAINT; Schema: openings; Owner: -
--

ALTER TABLE ONLY openings.standing
    ADD CONSTRAINT standing_pkey PRIMARY KEY (route, account_id, id);


--
-- Name: subject subject_pkey; Type: CONSTRAINT; Schema: openings; Owner: -
--

ALTER TABLE ONLY openings.subject
    ADD CONSTRAINT subject_pkey PRIMARY KEY (route, venue_id, subject_id);


--
-- Name: venue venue_pkey; Type: CONSTRAINT; Schema: openings; Owner: -
--

ALTER TABLE ONLY openings.venue
    ADD CONSTRAINT venue_pkey PRIMARY KEY (route, id);


--
-- Name: activation_host; Type: INDEX; Schema: openings; Owner: -
--

CREATE INDEX activation_host ON openings.activation USING btree (host_id, route, venue_id, round_id, resource);


--
-- Name: intent_booking; Type: INDEX; Schema: openings; Owner: -
--

CREATE INDEX intent_booking ON openings.intent USING btree (route, venue_id, booking) WHERE (booking IS NOT NULL);


--
-- Name: intent_host; Type: INDEX; Schema: openings; Owner: -
--

CREATE INDEX intent_host ON openings.intent USING btree (host_id, route, venue_id, account_id);


--
-- Name: intent_member; Type: INDEX; Schema: openings; Owner: -
--

CREATE INDEX intent_member ON openings.intent USING btree (account_id, route, venue_id) WHERE member;


--
-- Name: intent_owner; Type: INDEX; Schema: openings; Owner: -
--

CREATE INDEX intent_owner ON openings.intent USING btree (account_id, route, venue_id);


--
-- Name: intent_pool; Type: INDEX; Schema: openings; Owner: -
--

CREATE INDEX intent_pool ON openings.intent USING btree (route, venue_id, intent_id) WHERE (intent_id IS NOT NULL);


--
-- Name: notice_host; Type: INDEX; Schema: openings; Owner: -
--

CREATE INDEX notice_host ON openings.notice USING btree (host_id, route, venue_id, account_id, slot);


--
-- Name: notice_inbox; Type: INDEX; Schema: openings; Owner: -
--

CREATE UNIQUE INDEX notice_inbox ON openings.notice USING btree (route, account_id, notice_id);


--
-- Name: notice_prompts; Type: INDEX; Schema: openings; Owner: -
--

CREATE INDEX notice_prompts ON openings.notice USING btree (route, venue_id, round_id) WHERE (kind = ANY (ARRAY['poll'::text, 'confirm'::text, 'ready'::text]));


--
-- Name: notice_recipient; Type: INDEX; Schema: openings; Owner: -
--

CREATE INDEX notice_recipient ON openings.notice USING btree (account_id, route, venue_id, slot);


--
-- Name: pending_bookings; Type: INDEX; Schema: openings; Owner: -
--

CREATE INDEX pending_bookings ON openings.attempt USING btree (route, venue_id) WHERE (status = 'booked'::text);


--
-- Name: retained_intent_host; Type: INDEX; Schema: openings; Owner: -
--

CREATE INDEX retained_intent_host ON openings.retained_intent USING btree (host_id, route, venue_id, account_id, intent_id);


--
-- Name: retained_intent_owner; Type: INDEX; Schema: openings; Owner: -
--

CREATE INDEX retained_intent_owner ON openings.retained_intent USING btree (account_id, route, venue_id, intent_id);


--
-- Name: seat_host; Type: INDEX; Schema: openings; Owner: -
--

CREATE INDEX seat_host ON openings.seat USING btree (host_id, route, venue_id, round_id, account_id);


--
-- Name: seat_owner; Type: INDEX; Schema: openings; Owner: -
--

CREATE INDEX seat_owner ON openings.seat USING btree (account_id, route, venue_id, round_id);


--
-- Name: standing_active; Type: INDEX; Schema: openings; Owner: -
--

CREATE INDEX standing_active ON openings.standing USING btree (route, account_id, id) WHERE (deleted_at IS NULL);


--
-- Name: standing_offer_directory; Type: INDEX; Schema: openings; Owner: -
--

CREATE INDEX standing_offer_directory ON openings.standing_offer USING btree (route, subject_id, region_key, version_key, venue_id);


--
-- Name: standing_target; Type: INDEX; Schema: openings; Owner: -
--

CREATE UNIQUE INDEX standing_target ON openings.standing USING btree (route, account_id, subject_id, region_key, version_key) WHERE (deleted_at IS NULL);


--
-- Name: subject_directory; Type: INDEX; Schema: openings; Owner: -
--

CREATE INDEX subject_directory ON openings.subject USING btree (route, subject_id, venue_id);


--
-- Name: venue_directory; Type: INDEX; Schema: openings; Owner: -
--

CREATE INDEX venue_directory ON openings.venue USING btree (route, id) WHERE (listed AND (NOT retired) AND (owner_id IS NOT NULL));


--
-- Name: venue_due; Type: INDEX; Schema: openings; Owner: -
--

CREATE INDEX venue_due ON openings.venue USING btree (route, evaluate_at, id) WHERE ((evaluate_at IS NOT NULL) AND (owner_id IS NOT NULL) AND (NOT retired));


--
-- Name: venue_owner; Type: INDEX; Schema: openings; Owner: -
--

CREATE INDEX venue_owner ON openings.venue USING btree (owner_id, route, id);


--
-- Name: intent retain_closed_intent; Type: TRIGGER; Schema: openings; Owner: -
--

CREATE TRIGGER retain_closed_intent BEFORE UPDATE OF intent_id ON openings.intent FOR EACH ROW WHEN (((old.intent_id IS NOT NULL) AND (new.intent_id IS NULL))) EXECUTE FUNCTION openings.retain_closed_intent();


--
-- Name: activation activation_route_venue_id_round_id_fkey; Type: FK CONSTRAINT; Schema: openings; Owner: -
--

ALTER TABLE ONLY openings.activation
    ADD CONSTRAINT activation_route_venue_id_round_id_fkey FOREIGN KEY (route, venue_id, round_id) REFERENCES openings.attempt(route, venue_id, round_id);


--
-- Name: attempt attempt_route_venue_id_fkey; Type: FK CONSTRAINT; Schema: openings; Owner: -
--

ALTER TABLE ONLY openings.attempt
    ADD CONSTRAINT attempt_route_venue_id_fkey FOREIGN KEY (route, venue_id) REFERENCES openings.venue(route, id);


--
-- Name: intent intent_route_venue_id_fkey; Type: FK CONSTRAINT; Schema: openings; Owner: -
--

ALTER TABLE ONLY openings.intent
    ADD CONSTRAINT intent_route_venue_id_fkey FOREIGN KEY (route, venue_id) REFERENCES openings.venue(route, id);


--
-- Name: notice notice_route_venue_id_fkey; Type: FK CONSTRAINT; Schema: openings; Owner: -
--

ALTER TABLE ONLY openings.notice
    ADD CONSTRAINT notice_route_venue_id_fkey FOREIGN KEY (route, venue_id) REFERENCES openings.venue(route, id);


--
-- Name: seat seat_route_venue_id_round_id_fkey; Type: FK CONSTRAINT; Schema: openings; Owner: -
--

ALTER TABLE ONLY openings.seat
    ADD CONSTRAINT seat_route_venue_id_round_id_fkey FOREIGN KEY (route, venue_id, round_id) REFERENCES openings.attempt(route, venue_id, round_id);


--
-- Name: standing_offer standing_offer_route_venue_id_fkey; Type: FK CONSTRAINT; Schema: openings; Owner: -
--

ALTER TABLE ONLY openings.standing_offer
    ADD CONSTRAINT standing_offer_route_venue_id_fkey FOREIGN KEY (route, venue_id) REFERENCES openings.venue(route, id);


--
-- Name: subject subject_route_venue_id_fkey; Type: FK CONSTRAINT; Schema: openings; Owner: -
--

ALTER TABLE ONLY openings.subject
    ADD CONSTRAINT subject_route_venue_id_fkey FOREIGN KEY (route, venue_id) REFERENCES openings.venue(route, id);


--
-- PostgreSQL database dump complete
--


