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
-- Name: economy; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA economy;


--
-- Name: claim_funding_posting_key(); Type: FUNCTION; Schema: economy; Owner: -
--

CREATE FUNCTION economy.claim_funding_posting_key() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
BEGIN
  INSERT INTO economy.provider_posting_key VALUES (
    NEW.provider_namespace, NEW.provider_mode, NEW.source_kind, NEW.source_id, 'wallet_funding'
  );
  RETURN NEW;
END;
$$;


--
-- Name: project_pending_deposit(); Type: FUNCTION; Schema: economy; Owner: -
--

CREATE FUNCTION economy.project_pending_deposit() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
  was_pending boolean := false;
  is_pending boolean;
BEGIN
  IF NEW.direction <> 'deposit' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    was_pending := OLD.phase IN ('submitted', 'unknown');
  END IF;
  is_pending := NEW.phase IN ('submitted', 'unknown');
  IF is_pending = was_pending THEN
    RETURN NEW;
  END IF;

  IF is_pending THEN
    INSERT INTO economy.pending_deposit AS balance (book_id, asset_id, wallet_id, units)
    VALUES (NEW.book_id, NEW.asset_id, NEW.wallet_id, NEW.units)
    ON CONFLICT (book_id, asset_id, wallet_id) DO UPDATE SET units = balance.units + EXCLUDED.units;
  ELSE
    UPDATE economy.pending_deposit
    SET units = units - NEW.units
    WHERE book_id = NEW.book_id AND asset_id = NEW.asset_id AND wallet_id = NEW.wallet_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Pending deposit projection is missing for a dispatched intent';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: queue_asset_program_expiry(); Type: FUNCTION; Schema: economy; Owner: -
--

CREATE FUNCTION economy.queue_asset_program_expiry() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  INSERT INTO economy.asset_program_expiry (book_id, asset_id, expires_at)
  VALUES (NEW.book_id, NEW.asset_id, NEW.expires_at);
  RETURN NEW;
END;
$$;


--
-- Name: refresh_spot_price_level(); Type: FUNCTION; Schema: economy; Owner: -
--

CREATE FUNCTION economy.refresh_spot_price_level() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
  prior_lots bigint := 0;
  resting_lots bigint := 0;
  removed_lots bigint;
  level_lots numeric(38, 0);
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status = 'resting' THEN
    prior_lots := OLD.remaining_lots;
  END IF;
  IF NEW.status = 'resting' THEN
    resting_lots := NEW.remaining_lots;
  END IF;

  IF resting_lots > prior_lots THEN
    INSERT INTO economy.spot_price_level AS level (book_id, instrument_id, side, price, remaining_lots)
    VALUES (NEW.book_id, NEW.instrument_id, NEW.side, NEW.price, resting_lots - prior_lots)
    ON CONFLICT (book_id, instrument_id, side, price)
    DO UPDATE SET remaining_lots = level.remaining_lots + EXCLUDED.remaining_lots;
  ELSIF resting_lots < prior_lots THEN
    removed_lots := prior_lots - resting_lots;
    SELECT level.remaining_lots INTO level_lots
    FROM economy.spot_price_level AS level
    WHERE level.book_id = NEW.book_id AND level.instrument_id = NEW.instrument_id
      AND level.side = NEW.side AND level.price = NEW.price
    FOR UPDATE;

    IF level_lots IS NULL OR level_lots < removed_lots THEN
      RAISE EXCEPTION 'Spot price level does not cover its resting order';
    ELSIF level_lots = removed_lots THEN
      DELETE FROM economy.spot_price_level
      WHERE book_id = NEW.book_id AND instrument_id = NEW.instrument_id AND side = NEW.side AND price = NEW.price;
    ELSE
      UPDATE economy.spot_price_level SET remaining_lots = level_lots - removed_lots
      WHERE book_id = NEW.book_id AND instrument_id = NEW.instrument_id AND side = NEW.side AND price = NEW.price;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: reject_history_edit(); Type: FUNCTION; Schema: economy; Owner: -
--

CREATE FUNCTION economy.reject_history_edit() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
BEGIN
  RAISE EXCEPTION 'Economy history and asset definitions are immutable' USING ERRCODE = '23514';
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: asset; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.asset (
    book_id text NOT NULL,
    asset_id text NOT NULL,
    scale smallint NOT NULL,
    transferable boolean NOT NULL,
    inventory boolean DEFAULT false NOT NULL,
    CONSTRAINT asset_asset_id_check CHECK (((char_length(asset_id) >= 1) AND (char_length(asset_id) <= 64))),
    CONSTRAINT asset_book_id_check CHECK (((char_length(book_id) >= 1) AND (char_length(book_id) <= 64))),
    CONSTRAINT asset_scale_check CHECK (((scale >= 0) AND (scale <= 18)))
);


--
-- Name: asset_program; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.asset_program (
    book_id text NOT NULL,
    asset_id text NOT NULL,
    program_id text NOT NULL,
    version bigint NOT NULL,
    issuance_source text NOT NULL,
    supply_cap bigint NOT NULL,
    redeemable boolean NOT NULL,
    expires_at timestamp with time zone,
    CONSTRAINT asset_program_issuance_source_check CHECK (((char_length(issuance_source) >= 1) AND (char_length(issuance_source) <= 64))),
    CONSTRAINT asset_program_program_id_check CHECK (((char_length(program_id) >= 1) AND (char_length(program_id) <= 64))),
    CONSTRAINT asset_program_supply_cap_check CHECK ((supply_cap > 0)),
    CONSTRAINT asset_program_version_check CHECK ((version > 0))
);


--
-- Name: asset_program_expiry; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.asset_program_expiry (
    book_id text NOT NULL,
    asset_id text NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    retired_at timestamp with time zone,
    CONSTRAINT asset_program_expiry_check CHECK ((retired_at >= expires_at))
);


--
-- Name: asset_program_recipient; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.asset_program_recipient (
    book_id text NOT NULL,
    asset_id text NOT NULL,
    account_id uuid NOT NULL,
    expiry_cursor boolean DEFAULT false NOT NULL,
    CONSTRAINT asset_program_recipient_account_id_check CHECK ((account_id <> '00000000-0000-0000-0000-000000000000'::uuid))
);


--
-- Name: asset_program_source; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.asset_program_source (
    book_id text NOT NULL,
    asset_id text NOT NULL,
    program_id text NOT NULL,
    kind text NOT NULL,
    source_reference text NOT NULL,
    transaction_id uuid NOT NULL,
    CONSTRAINT asset_program_source_kind_check CHECK ((kind = ANY (ARRAY['mint'::text, 'redeem'::text]))),
    CONSTRAINT asset_program_source_source_reference_check CHECK (((char_length(source_reference) >= 1) AND (char_length(source_reference) <= 255)))
);


--
-- Name: auction; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.auction (
    book_id text NOT NULL,
    item_home_id text NOT NULL,
    auction_id text NOT NULL,
    item_id text NOT NULL,
    generation bigint NOT NULL,
    seller_id uuid NOT NULL,
    asset_id text NOT NULL,
    scale smallint NOT NULL,
    opening_amount bigint NOT NULL,
    closes_at bigint NOT NULL,
    fee_policy_version bigint NOT NULL,
    fee_bps bigint NOT NULL,
    fee_account_id uuid NOT NULL,
    accepted_sequence bigint DEFAULT 0 NOT NULL,
    state text DEFAULT 'open'::text NOT NULL,
    decided_at bigint,
    winning_bid_id text,
    refunds_pending boolean DEFAULT false NOT NULL,
    custody_pending boolean DEFAULT false NOT NULL,
    custody_receipt uuid,
    CONSTRAINT auction_accepted_sequence_check CHECK ((accepted_sequence >= 0)),
    CONSTRAINT auction_book_id_check CHECK (starts_with(book_id, 'test:'::text)),
    CONSTRAINT auction_check CHECK ((fee_account_id <> seller_id)),
    CONSTRAINT auction_check1 CHECK (((state = 'open'::text) = (decided_at IS NULL))),
    CONSTRAINT auction_check2 CHECK (((state = 'awarded'::text) = (winning_bid_id IS NOT NULL))),
    CONSTRAINT auction_check3 CHECK (((state <> 'cancelled'::text) OR (accepted_sequence = 0))),
    CONSTRAINT auction_check4 CHECK (((state = ANY (ARRAY['awarded'::text, 'no_sale'::text])) OR (NOT refunds_pending))),
    CONSTRAINT auction_check5 CHECK (((state = ANY (ARRAY['no_sale'::text, 'cancelled'::text])) OR ((NOT custody_pending) AND (custody_receipt IS NULL)))),
    CONSTRAINT auction_check6 CHECK (((NOT custody_pending) OR (custody_receipt IS NULL))),
    CONSTRAINT auction_closes_at_check CHECK ((closes_at > 0)),
    CONSTRAINT auction_fee_bps_check CHECK (((fee_bps >= 0) AND (fee_bps <= 10000))),
    CONSTRAINT auction_fee_policy_version_check CHECK ((fee_policy_version > 0)),
    CONSTRAINT auction_generation_check CHECK ((generation > 0)),
    CONSTRAINT auction_opening_amount_check CHECK ((opening_amount > 0)),
    CONSTRAINT auction_scale_check CHECK (((scale >= 0) AND (scale <= 18))),
    CONSTRAINT auction_state_check CHECK ((state = ANY (ARRAY['open'::text, 'awarded'::text, 'no_sale'::text, 'cancelled'::text])))
);


--
-- Name: auction_bid; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.auction_bid (
    book_id text NOT NULL,
    item_home_id text NOT NULL,
    auction_id text NOT NULL,
    bid_id text NOT NULL,
    bidder_id uuid NOT NULL,
    amount bigint NOT NULL,
    accepted_sequence bigint NOT NULL,
    closes_at bigint NOT NULL,
    state text DEFAULT 'active'::text NOT NULL,
    CONSTRAINT auction_bid_accepted_sequence_check CHECK ((accepted_sequence > 0)),
    CONSTRAINT auction_bid_amount_check CHECK ((amount > 0)),
    CONSTRAINT auction_bid_closes_at_check CHECK ((closes_at > 0)),
    CONSTRAINT auction_bid_state_check CHECK ((state = ANY (ARRAY['active'::text, 'replaced'::text, 'won'::text, 'refunded'::text])))
);


--
-- Name: auction_command; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.auction_command (
    book_id text NOT NULL,
    item_home_id text NOT NULL,
    actor_id uuid NOT NULL,
    kind text NOT NULL,
    operation_id text NOT NULL,
    digest text NOT NULL,
    auction_id text NOT NULL,
    bid_id text,
    CONSTRAINT auction_command_check CHECK (((kind = 'bid'::text) = (bid_id IS NOT NULL))),
    CONSTRAINT auction_command_digest_check CHECK ((length(digest) = 64)),
    CONSTRAINT auction_command_kind_check CHECK ((kind = ANY (ARRAY['create'::text, 'bid'::text, 'cancel'::text])))
);


--
-- Name: command_receipt; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.command_receipt (
    book_id text NOT NULL,
    origin_id uuid NOT NULL,
    namespace text NOT NULL,
    operation_id text NOT NULL,
    digest bytea NOT NULL,
    outcome text NOT NULL,
    CONSTRAINT command_receipt_digest_check CHECK ((octet_length(digest) = 32)),
    CONSTRAINT command_receipt_namespace_check CHECK ((namespace = ANY (ARRAY['wallet'::text, 'owner'::text]))),
    CONSTRAINT command_receipt_operation_id_check CHECK (((char_length(operation_id) >= 1) AND (char_length(operation_id) <= 255))),
    CONSTRAINT command_receipt_outcome_check CHECK ((outcome = ANY (ARRAY['ok'::text, 'asset_missing'::text, 'operation_conflict'::text, 'insufficient_funds'::text, 'asset_not_transferable'::text, 'hold_missing'::text, 'hold_closed'::text, 'allocation_missing'::text, 'allocation_closed'::text, 'invalid_amount'::text, 'invalid_operation'::text, 'program_ineligible'::text, 'program_expired'::text, 'program_supply_exceeded'::text])))
);


--
-- Name: commerce_evidence_receipt; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.commerce_evidence_receipt (
    provider_namespace text NOT NULL,
    provider_mode text NOT NULL,
    movement_id text NOT NULL,
    book_id text NOT NULL,
    order_id uuid NOT NULL,
    creator_id uuid NOT NULL,
    offer_id uuid NOT NULL,
    statement_id uuid NOT NULL,
    source_id text NOT NULL,
    movement_kind text NOT NULL,
    currency text NOT NULL,
    unit jsonb NOT NULL,
    amount_minor bigint NOT NULL,
    fee_minor bigint NOT NULL,
    net_minor bigint NOT NULL,
    economic_digest text NOT NULL,
    registered_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT commerce_evidence_receipt_book_id_check CHECK ((book_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$'::text)),
    CONSTRAINT commerce_evidence_receipt_check CHECK (((net_minor)::numeric = ((amount_minor)::numeric - (fee_minor)::numeric))),
    CONSTRAINT commerce_evidence_receipt_currency_check CHECK ((currency ~ '^[a-z]{3}$'::text)),
    CONSTRAINT commerce_evidence_receipt_economic_digest_check CHECK ((economic_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT commerce_evidence_receipt_movement_id_check CHECK ((movement_id ~ '^txn_[A-Za-z0-9]{1,250}$'::text)),
    CONSTRAINT commerce_evidence_receipt_movement_kind_check CHECK ((movement_kind = ANY (ARRAY['charge'::text, 'refund'::text, 'refund_reversal'::text, 'dispute'::text, 'dispute_reversal'::text]))),
    CONSTRAINT commerce_evidence_receipt_provider_mode_check CHECK ((provider_mode = 'test'::text)),
    CONSTRAINT commerce_evidence_receipt_provider_namespace_check CHECK ((provider_namespace ~ '^[A-Za-z0-9_-]{1,64}$'::text)),
    CONSTRAINT commerce_evidence_receipt_source_id_check CHECK (((char_length(source_id) >= 1) AND (char_length(source_id) <= 255)))
);


--
-- Name: creator_payout; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.creator_payout (
    book_id text NOT NULL,
    payout_id text NOT NULL,
    creator_id uuid NOT NULL,
    asset_id text NOT NULL,
    units bigint NOT NULL,
    provider_namespace text NOT NULL,
    provider_mode text NOT NULL,
    destination_ref text NOT NULL,
    status text NOT NULL,
    paid_movement_id text,
    returned_units bigint DEFAULT 0 NOT NULL,
    reserve_transaction_id uuid NOT NULL,
    CONSTRAINT creator_payout_check CHECK (((returned_units >= 0) AND (returned_units <= units))),
    CONSTRAINT creator_payout_check1 CHECK (((status = 'paid'::text) = (paid_movement_id IS NOT NULL))),
    CONSTRAINT creator_payout_check2 CHECK (((status = 'paid'::text) OR (returned_units = 0))),
    CONSTRAINT creator_payout_creator_id_check CHECK ((creator_id <> '00000000-0000-0000-0000-000000000000'::uuid)),
    CONSTRAINT creator_payout_destination_ref_check CHECK (((char_length(destination_ref) >= 1) AND (char_length(destination_ref) <= 255))),
    CONSTRAINT creator_payout_paid_movement_id_check CHECK (((char_length(paid_movement_id) >= 1) AND (char_length(paid_movement_id) <= 255))),
    CONSTRAINT creator_payout_payout_id_check CHECK (((char_length(payout_id) >= 1) AND (char_length(payout_id) <= 64))),
    CONSTRAINT creator_payout_provider_mode_check CHECK ((provider_mode = ANY (ARRAY['test'::text, 'live'::text]))),
    CONSTRAINT creator_payout_provider_namespace_check CHECK (((char_length(provider_namespace) >= 1) AND (char_length(provider_namespace) <= 255))),
    CONSTRAINT creator_payout_status_check CHECK ((status = ANY (ARRAY['reserved'::text, 'paid'::text, 'released'::text]))),
    CONSTRAINT creator_payout_units_check CHECK ((units > 0))
);


--
-- Name: creator_posting; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.creator_posting (
    source_namespace text NOT NULL,
    source_mode text NOT NULL,
    source_kind text NOT NULL,
    source_id text NOT NULL,
    book_id text NOT NULL,
    asset_id text NOT NULL,
    payout_id text,
    digest bytea NOT NULL,
    transaction_id uuid NOT NULL,
    CONSTRAINT creator_posting_check CHECK (((source_kind = 'accrual'::text) = (source_mode = 'owner'::text))),
    CONSTRAINT creator_posting_check1 CHECK (((source_kind = 'accrual'::text) = (payout_id IS NULL))),
    CONSTRAINT creator_posting_digest_check CHECK ((octet_length(digest) = 32)),
    CONSTRAINT creator_posting_source_id_check CHECK (((char_length(source_id) >= 1) AND (char_length(source_id) <= 255))),
    CONSTRAINT creator_posting_source_kind_check CHECK ((source_kind = ANY (ARRAY['accrual'::text, 'movement'::text, 'refusal'::text]))),
    CONSTRAINT creator_posting_source_mode_check CHECK ((source_mode = ANY (ARRAY['owner'::text, 'test'::text, 'live'::text]))),
    CONSTRAINT creator_posting_source_namespace_check CHECK (((char_length(source_namespace) >= 1) AND (char_length(source_namespace) <= 255)))
);


--
-- Name: entry; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.entry (
    book_id text NOT NULL,
    asset_id text NOT NULL,
    account_id uuid NOT NULL,
    "position" bigint NOT NULL,
    transaction_id uuid NOT NULL,
    posted_delta bigint NOT NULL,
    held_delta bigint NOT NULL,
    CONSTRAINT entry_check CHECK (((posted_delta <> 0) OR (held_delta <> 0))),
    CONSTRAINT entry_position_check CHECK (("position" > 0))
);


--
-- Name: funding_control_account; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.funding_control_account (
    book_id text NOT NULL,
    asset_id text NOT NULL,
    account_role text NOT NULL,
    reference text NOT NULL,
    account_id uuid NOT NULL,
    CONSTRAINT funding_control_account_account_id_check CHECK ((account_id <> '00000000-0000-0000-0000-000000000000'::uuid)),
    CONSTRAINT funding_control_account_account_role_check CHECK ((account_role = ANY (ARRAY['provider_clearing'::text, 'chargeback_receivable'::text, 'creator_expense'::text, 'creator_payable'::text]))),
    CONSTRAINT funding_control_account_reference_check CHECK (((char_length(reference) >= 1) AND (char_length(reference) <= 263)))
);


--
-- Name: funding_dispatch; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.funding_dispatch (
    book_id text NOT NULL,
    intent_id text NOT NULL,
    attempt_id text NOT NULL,
    action text NOT NULL,
    due_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    active_claim_id uuid,
    closed_at timestamp with time zone,
    test_lane text,
    CONSTRAINT funding_dispatch_action_check CHECK ((action = ANY (ARRAY['submit'::text, 'reconcile'::text]))),
    CONSTRAINT funding_dispatch_test_lane_check CHECK ((test_lane ~ '^[0-9a-f]{64}$'::text))
);


--
-- Name: funding_dispatch_claim; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.funding_dispatch_claim (
    book_id text NOT NULL,
    intent_id text NOT NULL,
    claim_id uuid NOT NULL,
    action text NOT NULL,
    lease_until timestamp with time zone NOT NULL,
    acknowledgment text,
    CONSTRAINT funding_dispatch_claim_acknowledgment_check CHECK (((char_length(acknowledgment) >= 1) AND (char_length(acknowledgment) <= 4096))),
    CONSTRAINT funding_dispatch_claim_action_check CHECK ((action = ANY (ARRAY['submit'::text, 'reconcile'::text])))
);


--
-- Name: funding_evidence; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.funding_evidence (
    provider_namespace text NOT NULL,
    provider_mode text NOT NULL,
    source_kind text NOT NULL,
    source_id text NOT NULL,
    book_id text NOT NULL,
    intent_id text NOT NULL,
    fingerprint text NOT NULL,
    recorded_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT funding_evidence_fingerprint_check CHECK (((char_length(fingerprint) >= 1) AND (char_length(fingerprint) <= 4096))),
    CONSTRAINT funding_evidence_source_id_check CHECK (((char_length(source_id) >= 1) AND (char_length(source_id) <= 255))),
    CONSTRAINT funding_evidence_source_kind_check CHECK ((source_kind = ANY (ARRAY['movement'::text, 'refusal'::text])))
);


--
-- Name: funding_intent; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.funding_intent (
    book_id text NOT NULL,
    intent_id text NOT NULL,
    wallet_id uuid NOT NULL,
    asset_id text NOT NULL,
    units bigint NOT NULL,
    direction text NOT NULL,
    provider_namespace text NOT NULL,
    provider_mode text NOT NULL,
    destination_ref text NOT NULL,
    phase text NOT NULL,
    confirmed_movement_id text,
    reversed_units bigint NOT NULL,
    CONSTRAINT funding_intent_check CHECK (((reversed_units >= 0) AND (reversed_units <= units))),
    CONSTRAINT funding_intent_check1 CHECK (((phase <> 'awaiting_hold'::text) OR (direction = 'withdrawal'::text))),
    CONSTRAINT funding_intent_check2 CHECK (((phase = ANY (ARRAY['confirmed'::text, 'reversed'::text])) = (confirmed_movement_id IS NOT NULL))),
    CONSTRAINT funding_intent_check3 CHECK (((confirmed_movement_id IS NOT NULL) OR (reversed_units = 0))),
    CONSTRAINT funding_intent_check4 CHECK (((phase = 'reversed'::text) = (reversed_units = units))),
    CONSTRAINT funding_intent_confirmed_movement_id_check CHECK (((char_length(confirmed_movement_id) >= 1) AND (char_length(confirmed_movement_id) <= 255))),
    CONSTRAINT funding_intent_destination_ref_check CHECK (((char_length(destination_ref) >= 1) AND (char_length(destination_ref) <= 255))),
    CONSTRAINT funding_intent_direction_check CHECK ((direction = ANY (ARRAY['deposit'::text, 'withdrawal'::text]))),
    CONSTRAINT funding_intent_intent_id_check CHECK ((intent_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$'::text)),
    CONSTRAINT funding_intent_phase_check CHECK ((phase = ANY (ARRAY['awaiting_hold'::text, 'ready'::text, 'submitted'::text, 'unknown'::text, 'refused'::text, 'confirmed'::text, 'reversed'::text]))),
    CONSTRAINT funding_intent_provider_mode_check CHECK ((provider_mode = ANY (ARRAY['test'::text, 'live'::text]))),
    CONSTRAINT funding_intent_provider_namespace_check CHECK (((char_length(provider_namespace) >= 1) AND (char_length(provider_namespace) <= 255))),
    CONSTRAINT funding_intent_units_check CHECK ((units > 0)),
    CONSTRAINT funding_intent_wallet_id_check CHECK ((wallet_id <> '00000000-0000-0000-0000-000000000000'::uuid))
);


--
-- Name: funding_posting; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.funding_posting (
    provider_namespace text NOT NULL,
    provider_mode text NOT NULL,
    source_kind text NOT NULL,
    source_id text NOT NULL,
    book_id text NOT NULL,
    asset_id text NOT NULL,
    transaction_id uuid NOT NULL
);


--
-- Name: hold; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.hold (
    book_id text NOT NULL,
    asset_id text NOT NULL,
    account_id uuid NOT NULL,
    hold_id text NOT NULL,
    reserve_transaction_id uuid NOT NULL,
    original bigint NOT NULL,
    remaining bigint NOT NULL,
    captured bigint DEFAULT 0 NOT NULL,
    released bigint DEFAULT 0 NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    closed_at timestamp with time zone,
    allocated bigint DEFAULT 0 NOT NULL,
    CONSTRAINT hold_account_id_check CHECK ((account_id <> '00000000-0000-0000-0000-000000000000'::uuid)),
    CONSTRAINT hold_captured_check CHECK ((captured >= 0)),
    CONSTRAINT hold_check CHECK (((original)::numeric = (((remaining)::numeric + (captured)::numeric) + (released)::numeric))),
    CONSTRAINT hold_check1 CHECK (((remaining = 0) = (closed_at IS NOT NULL))),
    CONSTRAINT hold_check2 CHECK (((allocated >= 0) AND (allocated <= remaining))),
    CONSTRAINT hold_hold_id_check CHECK (((char_length(hold_id) >= 1) AND (char_length(hold_id) <= 255))),
    CONSTRAINT hold_original_check CHECK ((original > 0)),
    CONSTRAINT hold_released_check CHECK ((released >= 0)),
    CONSTRAINT hold_remaining_check CHECK ((remaining >= 0))
);


--
-- Name: hold_allocation; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.hold_allocation (
    book_id text NOT NULL,
    asset_id text NOT NULL,
    account_id uuid NOT NULL,
    hold_id text NOT NULL,
    purpose text NOT NULL,
    reference text NOT NULL,
    amount bigint NOT NULL,
    status text NOT NULL,
    recipient_id uuid,
    allocation_transaction_id uuid NOT NULL,
    allocated_at timestamp with time zone NOT NULL,
    terminal_transaction_id uuid,
    resolved_at timestamp with time zone,
    captured bigint DEFAULT 0 NOT NULL,
    CONSTRAINT hold_allocation_amount_check CHECK ((amount > 0)),
    CONSTRAINT hold_allocation_captured_check CHECK (((captured >= 0) AND (captured <= amount))),
    CONSTRAINT hold_allocation_captured_status CHECK (((status = 'captured'::text) = (captured > 0))),
    CONSTRAINT hold_allocation_check CHECK (((status = 'captured'::text) = (recipient_id IS NOT NULL))),
    CONSTRAINT hold_allocation_check1 CHECK (((status = 'protected'::text) = (terminal_transaction_id IS NULL))),
    CONSTRAINT hold_allocation_check2 CHECK (((terminal_transaction_id IS NULL) = (resolved_at IS NULL))),
    CONSTRAINT hold_allocation_partial_check CHECK (((purpose = 'inference'::text) OR (captured = 0) OR (captured = amount))),
    CONSTRAINT hold_allocation_purpose_check CHECK ((purpose = ANY (ARRAY['spot_fill'::text, 'market_trade'::text, 'withdrawal'::text, 'prediction_position'::text, 'inference'::text]))),
    CONSTRAINT hold_allocation_reference_check CHECK (((char_length(reference) >= 1) AND (char_length(reference) <= 255))),
    CONSTRAINT hold_allocation_status_check CHECK ((status = ANY (ARRAY['protected'::text, 'captured'::text, 'released'::text])))
);


--
-- Name: inference; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.inference (
    book_id text NOT NULL,
    quote_id uuid NOT NULL,
    account_id uuid NOT NULL,
    purpose text NOT NULL,
    request_hash text NOT NULL,
    price_version text NOT NULL,
    max_input_tokens integer NOT NULL,
    max_output_tokens integer NOT NULL,
    maximum bigint NOT NULL,
    expires_at timestamp(3) with time zone NOT NULL,
    command_hash text,
    reserved_at timestamp(3) with time zone,
    review_at timestamp(3) with time zone,
    status text DEFAULT 'quoted'::text NOT NULL,
    input_tokens integer,
    output_tokens integer,
    cost bigint,
    operator_id uuid,
    evidence_id uuid,
    resolved_at timestamp(3) with time zone,
    CONSTRAINT inference_max_input_tokens_check CHECK ((max_input_tokens > 0)),
    CONSTRAINT inference_max_output_tokens_check CHECK ((max_output_tokens > 0)),
    CONSTRAINT inference_maximum_check CHECK ((maximum > 0)),
    CONSTRAINT inference_purpose_check CHECK ((purpose = ANY (ARRAY['book_plan'::text, 'book_shortlist'::text, 'book_preview'::text, 'feed_tuning'::text, 'list_order'::text]))),
    CONSTRAINT inference_reservation CHECK ((((status = 'quoted'::text) = (command_hash IS NULL)) AND ((status = ANY (ARRAY['quoted'::text, 'declined_balance'::text, 'declined_limit'::text])) = (reserved_at IS NULL)) AND ((reserved_at IS NULL) = (review_at IS NULL)))),
    CONSTRAINT inference_review CHECK ((((operator_id IS NULL) = (evidence_id IS NULL)) AND ((operator_id IS NULL) OR (resolved_at IS NOT NULL)))),
    CONSTRAINT inference_settlement CHECK ((((status = ANY (ARRAY['quoted'::text, 'reserved'::text, 'uncertain'::text])) AND (input_tokens IS NULL) AND (output_tokens IS NULL) AND (cost IS NULL) AND (resolved_at IS NULL)) OR ((status = ANY (ARRAY['released'::text, 'declined_balance'::text, 'declined_limit'::text])) AND (input_tokens IS NULL) AND (output_tokens IS NULL) AND (cost IS NOT NULL) AND (cost = 0) AND (resolved_at IS NOT NULL)) OR ((status = 'captured'::text) AND (input_tokens IS NOT NULL) AND (input_tokens >= 0) AND (output_tokens IS NOT NULL) AND (output_tokens >= 0) AND (cost IS NOT NULL) AND ((cost >= 0) AND (cost <= maximum)) AND (resolved_at IS NOT NULL))))
);


--
-- Name: inference_daily; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.inference_daily (
    book_id text NOT NULL,
    account_id uuid NOT NULL,
    asset_id text NOT NULL,
    reserved_day date NOT NULL,
    committed bigint NOT NULL,
    CONSTRAINT inference_daily_committed_check CHECK ((committed >= 0))
);


--
-- Name: inference_price; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.inference_price (
    book_id text NOT NULL,
    price_version text NOT NULL,
    asset_id text NOT NULL,
    recipient_id uuid NOT NULL,
    model text NOT NULL,
    input_per_million bigint NOT NULL,
    output_per_million bigint NOT NULL,
    CONSTRAINT inference_price_check CHECK (((input_per_million > 0) OR (output_per_million > 0))),
    CONSTRAINT inference_price_input_per_million_check CHECK ((input_per_million >= 0)),
    CONSTRAINT inference_price_output_per_million_check CHECK ((output_per_million >= 0))
);


--
-- Name: journal; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.journal (
    book_id text NOT NULL,
    origin_id uuid NOT NULL,
    namespace text NOT NULL,
    operation_id text NOT NULL,
    asset_id text NOT NULL,
    transaction_id uuid NOT NULL,
    kind text NOT NULL,
    hold_id text,
    recorded_at timestamp with time zone NOT NULL,
    CONSTRAINT journal_hold_kind_check CHECK (((kind = ANY (ARRAY['reserve'::text, 'capture'::text, 'release'::text, 'expire'::text, 'release_amount'::text, 'allocate'::text, 'capture_allocation'::text, 'release_allocation'::text, 'withdrawal'::text, 'withdrawal_refusal'::text])) = (hold_id IS NOT NULL))),
    CONSTRAINT journal_kind_check CHECK ((kind = ANY (ARRAY['issue'::text, 'transfer'::text, 'reserve'::text, 'capture'::text, 'release'::text, 'expire'::text, 'release_amount'::text, 'allocate'::text, 'capture_allocation'::text, 'release_allocation'::text, 'deposit'::text, 'withdrawal'::text, 'withdrawal_return'::text, 'chargeback'::text, 'withdrawal_refusal'::text, 'creator_accrual'::text, 'creator_payout_reserve'::text, 'creator_payout'::text, 'creator_payout_refusal'::text, 'creator_payout_return'::text, 'redeem'::text, 'credit_expiry'::text]))),
    CONSTRAINT journal_wallet_kind_check CHECK (((kind = ANY (ARRAY['transfer'::text, 'redeem'::text])) = (namespace = 'wallet'::text)))
);


--
-- Name: market_funds_receipt; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.market_funds_receipt (
    book_id text NOT NULL,
    instruction_id text NOT NULL,
    trade_id text NOT NULL,
    work jsonb NOT NULL,
    receipt_id uuid NOT NULL,
    CONSTRAINT market_funds_receipt_work_check CHECK ((jsonb_typeof(work) = 'object'::text))
);


--
-- Name: market_funds_trade; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.market_funds_trade (
    book_id text NOT NULL,
    trade_id text NOT NULL,
    binding jsonb NOT NULL,
    escrow_id uuid NOT NULL,
    funded boolean NOT NULL,
    phase text NOT NULL,
    decided_at bigint,
    CONSTRAINT market_funds_trade_binding_check CHECK ((jsonb_typeof(binding) = 'object'::text)),
    CONSTRAINT market_funds_trade_check CHECK (((phase = 'prepared'::text) = (decided_at IS NULL))),
    CONSTRAINT market_funds_trade_check1 CHECK ((funded OR (phase = ANY (ARRAY['fenced'::text, 'released'::text])))),
    CONSTRAINT market_funds_trade_decided_at_check CHECK ((decided_at >= 0)),
    CONSTRAINT market_funds_trade_phase_check CHECK ((phase = ANY (ARRAY['prepared'::text, 'fenced'::text, 'released'::text, 'escrowed'::text, 'settled'::text])))
);


--
-- Name: market_item; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.market_item (
    home_id text NOT NULL,
    item_id text NOT NULL,
    initial_holder_id text NOT NULL,
    holder_id text NOT NULL,
    generation bigint DEFAULT 1 NOT NULL,
    marketable boolean NOT NULL,
    release_source jsonb,
    definition_id text,
    CONSTRAINT market_item_definition_id_check CHECK (((char_length(definition_id) >= 1) AND (char_length(definition_id) <= 64))),
    CONSTRAINT market_item_generation_check CHECK ((generation > 0)),
    CONSTRAINT market_item_release_source_valid CHECK (((release_source IS NULL) OR (((jsonb_typeof(release_source) = 'object'::text) AND (release_source ?& ARRAY['packageId'::text, 'releaseId'::text, 'repository'::text, 'commit'::text, 'license'::text, 'decisionId'::text, 'policyVersion'::text]) AND ((length((release_source ->> 'packageId'::text)) >= 1) AND (length((release_source ->> 'packageId'::text)) <= 160)) AND ((length((release_source ->> 'releaseId'::text)) >= 1) AND (length((release_source ->> 'releaseId'::text)) <= 128)) AND ((length((release_source ->> 'repository'::text)) >= 1) AND (length((release_source ->> 'repository'::text)) <= 2048)) AND ((length((release_source ->> 'commit'::text)) >= 1) AND (length((release_source ->> 'commit'::text)) <= 128)) AND ((length((release_source ->> 'license'::text)) >= 1) AND (length((release_source ->> 'license'::text)) <= 128)) AND ((length((release_source ->> 'decisionId'::text)) >= 1) AND (length((release_source ->> 'decisionId'::text)) <= 128)) AND ((length((release_source ->> 'policyVersion'::text)) >= 1) AND (length((release_source ->> 'policyVersion'::text)) <= 128))) IS TRUE)))
);


--
-- Name: market_item_listing; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.market_item_listing (
    home_id text NOT NULL,
    book_id text NOT NULL,
    listing_id text NOT NULL,
    item_id text NOT NULL,
    holder_id text NOT NULL,
    generation bigint NOT NULL,
    reservation_id text NOT NULL,
    protected_until bigint,
    phase text NOT NULL,
    trade_id text,
    CONSTRAINT market_item_listing_check CHECK (((phase <> 'reserved'::text) OR (trade_id IS NULL))),
    CONSTRAINT market_item_listing_check1 CHECK (((phase <> ALL (ARRAY['prepared'::text, 'fenced'::text, 'delivered'::text])) OR (trade_id IS NOT NULL))),
    CONSTRAINT market_item_listing_generation_check CHECK ((generation > 0)),
    CONSTRAINT market_item_listing_phase_check CHECK ((phase = ANY (ARRAY['reserved'::text, 'prepared'::text, 'fenced'::text, 'released'::text, 'delivered'::text]))),
    CONSTRAINT market_item_listing_protected_until_check CHECK ((protected_until > 0))
);


--
-- Name: market_item_receipt; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.market_item_receipt (
    home_id text NOT NULL,
    book_id text NOT NULL,
    instruction_id text NOT NULL,
    work jsonb NOT NULL,
    receipt_id uuid NOT NULL,
    observed_generation bigint,
    CONSTRAINT market_item_receipt_observed_generation_check CHECK ((observed_generation > 0)),
    CONSTRAINT market_item_receipt_work_check CHECK ((jsonb_typeof(work) = 'object'::text))
);


--
-- Name: market_item_trade; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.market_item_trade (
    home_id text NOT NULL,
    book_id text NOT NULL,
    trade_id text NOT NULL,
    listing_id text NOT NULL,
    binding jsonb NOT NULL,
    phase text NOT NULL,
    decided_at bigint,
    CONSTRAINT market_item_trade_binding_check CHECK ((jsonb_typeof(binding) = 'object'::text)),
    CONSTRAINT market_item_trade_check CHECK (((phase = 'prepared'::text) = (decided_at IS NULL))),
    CONSTRAINT market_item_trade_decided_at_check CHECK ((decided_at >= 0)),
    CONSTRAINT market_item_trade_phase_check CHECK ((phase = ANY (ARRAY['prepared'::text, 'fenced'::text, 'released'::text, 'delivered'::text])))
);


--
-- Name: market_listing; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.market_listing (
    book_id text NOT NULL,
    listing_id text NOT NULL,
    item_home_id text NOT NULL,
    item_id text NOT NULL,
    reservation_id text NOT NULL,
    revision bigint NOT NULL,
    payload jsonb NOT NULL,
    CONSTRAINT market_listing_payload_check CHECK ((jsonb_typeof(payload) = 'object'::text)),
    CONSTRAINT market_listing_revision_check CHECK ((revision >= 0))
);


--
-- Name: market_repair_request; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.market_repair_request (
    transaction_id uuid NOT NULL,
    book_id text NOT NULL,
    node text NOT NULL,
    item_home_id text NOT NULL,
    trade_id text NOT NULL,
    available_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    claim_id uuid,
    attempts smallint DEFAULT 0 NOT NULL,
    last_failure text,
    finished_at timestamp with time zone,
    outcome text,
    CONSTRAINT market_repair_request_attempts_check CHECK (((attempts >= 0) AND (attempts <= 5))),
    CONSTRAINT market_repair_request_check CHECK (((finished_at IS NULL) = (outcome IS NULL))),
    CONSTRAINT market_repair_request_check1 CHECK (((finished_at IS NULL) OR ((claim_id IS NULL) AND (last_failure IS NULL)))),
    CONSTRAINT market_repair_request_last_failure_check CHECK ((last_failure = ANY (ARRAY['owner_retry'::text, 'unavailable'::text]))),
    CONSTRAINT market_repair_request_node_check CHECK (((length(btrim(node)) > 0) AND (length(node) <= 255))),
    CONSTRAINT market_repair_request_outcome_check CHECK ((outcome = ANY (ARRAY['completed'::text, 'not_found'::text])))
);


--
-- Name: market_trade; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.market_trade (
    book_id text NOT NULL,
    trade_id text NOT NULL,
    listing_id text NOT NULL,
    revision bigint NOT NULL,
    prepare_until bigint NOT NULL,
    payload jsonb NOT NULL,
    decision_pending boolean GENERATED ALWAYS AS (((payload -> 'decision'::text) = 'null'::jsonb)) STORED NOT NULL,
    prepared boolean GENERATED ALWAYS AS (((payload -> 'receipts'::text) ?& ARRAY['prepare_item'::text, 'prepare_funds'::text])) STORED NOT NULL,
    CONSTRAINT market_trade_payload_check CHECK ((jsonb_typeof(payload) = 'object'::text)),
    CONSTRAINT market_trade_prepare_until_check CHECK ((prepare_until > 0)),
    CONSTRAINT market_trade_revision_check CHECK ((revision >= 0))
);


--
-- Name: market_work; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.market_work (
    book_id text NOT NULL,
    instruction_id text NOT NULL,
    listing_id text NOT NULL,
    trade_id text,
    owner_kind text NOT NULL,
    owner_id text NOT NULL,
    payload jsonb NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    claim_id uuid,
    available_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    receipt jsonb,
    CONSTRAINT market_work_check CHECK (((status = 'acknowledged'::text) = (receipt IS NOT NULL))),
    CONSTRAINT market_work_check1 CHECK (((status <> 'acknowledged'::text) OR (claim_id IS NOT NULL))),
    CONSTRAINT market_work_owner_kind_check CHECK ((owner_kind = ANY (ARRAY['item'::text, 'ledger'::text]))),
    CONSTRAINT market_work_payload_check CHECK ((jsonb_typeof(payload) = 'object'::text)),
    CONSTRAINT market_work_receipt_check CHECK (((receipt IS NULL) OR (jsonb_typeof(receipt) = 'object'::text))),
    CONSTRAINT market_work_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'acknowledged'::text, 'superseded'::text])))
);


--
-- Name: owner_page; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.owner_page (
    book_id text NOT NULL,
    lane text NOT NULL,
    scope text NOT NULL,
    lease_id uuid,
    next_run timestamp with time zone NOT NULL,
    after_instrument text,
    credit_asset text,
    credit_expires_at timestamp with time zone,
    CONSTRAINT owner_page_check CHECK (
CASE
    WHEN (lane = ANY (ARRAY['market'::text, 'test_funding'::text])) THEN (scope ~ '^[0-9a-f]{64}$'::text)
    ELSE (scope = ''::text)
END),
    CONSTRAINT owner_page_check1 CHECK (((lane = 'matches'::text) OR (after_instrument IS NULL))),
    CONSTRAINT owner_page_check2 CHECK (((lane = 'expiry'::text) OR (credit_asset IS NULL))),
    CONSTRAINT owner_page_check3 CHECK (((credit_asset IS NULL) = (credit_expires_at IS NULL))),
    CONSTRAINT owner_page_lane_check CHECK ((lane = ANY (ARRAY['matches'::text, 'fills'::text, 'expiry'::text, 'market'::text, 'test_funding'::text])))
);


--
-- Name: pending_deposit; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.pending_deposit (
    book_id text NOT NULL,
    asset_id text NOT NULL,
    wallet_id uuid NOT NULL,
    units numeric(39,0) NOT NULL,
    CONSTRAINT pending_deposit_units_check CHECK ((units >= (0)::numeric))
);


--
-- Name: position; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy."position" (
    book_id text NOT NULL,
    asset_id text NOT NULL,
    account_id uuid NOT NULL,
    posted bigint DEFAULT 0 NOT NULL,
    held bigint DEFAULT 0 NOT NULL,
    restricted bigint DEFAULT 0 NOT NULL,
    revision bigint DEFAULT 0 NOT NULL,
    account_role text DEFAULT 'wallet'::text NOT NULL,
    inventory boolean DEFAULT false NOT NULL,
    CONSTRAINT position_account_role_check CHECK ((account_role = ANY (ARRAY['wallet'::text, 'issuer'::text, 'provider_clearing'::text, 'chargeback_receivable'::text, 'creator_expense'::text, 'creator_payable'::text]))),
    CONSTRAINT position_balance_by_role_check CHECK ((((account_role = 'wallet'::text) AND ((posted)::numeric >= ((held)::numeric + (restricted)::numeric))) OR ((account_role = 'creator_payable'::text) AND (posted >= held) AND (restricted = 0)) OR ((account_role <> ALL (ARRAY['wallet'::text, 'creator_payable'::text])) AND (held = 0) AND (restricted = 0)))),
    CONSTRAINT position_check CHECK (((held >= 0) AND (restricted >= 0))),
    CONSTRAINT position_issuer_role_check CHECK (((account_role = 'issuer'::text) = (account_id = '00000000-0000-0000-0000-000000000000'::uuid))),
    CONSTRAINT position_revision_check CHECK ((revision >= 0))
);


--
-- Name: prediction_market; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.prediction_market (
    book_id text NOT NULL,
    market_id text NOT NULL,
    asset_id text NOT NULL,
    question text NOT NULL,
    resolution_rule text NOT NULL,
    source_id text NOT NULL,
    source_url text NOT NULL,
    close_zone text NOT NULL,
    closes_at timestamp with time zone NOT NULL,
    challenge_seconds integer NOT NULL,
    collateral_cap bigint NOT NULL,
    match_id text,
    resolution_id text,
    outcome text,
    resolution_reason text,
    resolved_at timestamp with time zone,
    settled_at timestamp with time zone,
    CONSTRAINT prediction_market_book_id_check CHECK ((book_id ~~ 'test:%'::text)),
    CONSTRAINT prediction_market_challenge_seconds_check CHECK (((challenge_seconds >= 1) AND (challenge_seconds <= 604800))),
    CONSTRAINT prediction_market_check CHECK (((resolved_at IS NULL) = (resolution_id IS NULL))),
    CONSTRAINT prediction_market_check1 CHECK (((resolved_at IS NULL) = (outcome IS NULL))),
    CONSTRAINT prediction_market_check2 CHECK (((resolved_at IS NULL) = (resolution_reason IS NULL))),
    CONSTRAINT prediction_market_check3 CHECK (((outcome = 'void'::text) = (resolution_reason <> 'source_confirmed'::text))),
    CONSTRAINT prediction_market_check4 CHECK (((settled_at IS NULL) OR ((match_id IS NOT NULL) AND (resolved_at IS NOT NULL) AND (settled_at >= resolved_at)))),
    CONSTRAINT prediction_market_close_zone_check CHECK (((char_length(close_zone) >= 1) AND (char_length(close_zone) <= 64))),
    CONSTRAINT prediction_market_collateral_cap_check CHECK ((collateral_cap >= 2)),
    CONSTRAINT prediction_market_market_id_check CHECK (((char_length(market_id) >= 1) AND (char_length(market_id) <= 64))),
    CONSTRAINT prediction_market_match_id_check CHECK (((char_length(match_id) >= 1) AND (char_length(match_id) <= 64))),
    CONSTRAINT prediction_market_outcome_check CHECK ((outcome = ANY (ARRAY['yes'::text, 'no'::text, 'void'::text]))),
    CONSTRAINT prediction_market_question_check CHECK (((char_length(question) >= 1) AND (char_length(question) <= 256))),
    CONSTRAINT prediction_market_resolution_reason_check CHECK ((resolution_reason = ANY (ARRAY['source_confirmed'::text, 'missing_evidence'::text, 'disputed_evidence'::text]))),
    CONSTRAINT prediction_market_resolution_rule_check CHECK (((char_length(resolution_rule) >= 1) AND (char_length(resolution_rule) <= 1024))),
    CONSTRAINT prediction_market_source_id_check CHECK (((char_length(source_id) >= 1) AND (char_length(source_id) <= 64))),
    CONSTRAINT prediction_market_source_url_check CHECK (((char_length(source_url) >= 1) AND (char_length(source_url) <= 2048)))
);


--
-- Name: prediction_observation; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.prediction_observation (
    book_id text NOT NULL,
    market_id text NOT NULL,
    observation_id text NOT NULL,
    source_reference text NOT NULL,
    source_sha256 text NOT NULL,
    source_snapshot text NOT NULL,
    observed_outcome text NOT NULL,
    observed_at timestamp with time zone NOT NULL,
    CONSTRAINT prediction_observation_observation_id_check CHECK (((char_length(observation_id) >= 1) AND (char_length(observation_id) <= 64))),
    CONSTRAINT prediction_observation_observed_outcome_check CHECK ((observed_outcome = ANY (ARRAY['yes'::text, 'no'::text, 'ambiguous'::text]))),
    CONSTRAINT prediction_observation_source_reference_check CHECK (((char_length(source_reference) >= 1) AND (char_length(source_reference) <= 256))),
    CONSTRAINT prediction_observation_source_sha256_check CHECK ((source_sha256 ~ '^[a-f0-9]{64}$'::text)),
    CONSTRAINT prediction_observation_source_snapshot_check CHECK (((octet_length(source_snapshot) >= 1) AND (octet_length(source_snapshot) <= 2048)))
);


--
-- Name: prediction_order; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.prediction_order (
    book_id text NOT NULL,
    market_id text NOT NULL,
    side text NOT NULL,
    account_id uuid NOT NULL,
    stake bigint NOT NULL,
    expected_opposing_stake bigint NOT NULL,
    CONSTRAINT prediction_order_expected_opposing_stake_check CHECK ((expected_opposing_stake > 0)),
    CONSTRAINT prediction_order_side_check CHECK ((side = ANY (ARRAY['yes'::text, 'no'::text]))),
    CONSTRAINT prediction_order_stake_check CHECK ((stake > 0))
);


--
-- Name: prediction_position; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.prediction_position (
    book_id text NOT NULL,
    market_id text NOT NULL,
    asset_id text NOT NULL,
    side text NOT NULL,
    account_id uuid NOT NULL,
    stake bigint NOT NULL,
    hold_id text NOT NULL,
    allocation_transaction_id uuid NOT NULL,
    return_units bigint,
    payout_units bigint,
    terminal_transaction_id uuid,
    payout_transaction_id uuid,
    CONSTRAINT prediction_position_check CHECK (((return_units = 0) OR (return_units = stake))),
    CONSTRAINT prediction_position_check1 CHECK (((terminal_transaction_id IS NULL) = (return_units IS NULL))),
    CONSTRAINT prediction_position_check2 CHECK (((terminal_transaction_id IS NULL) = (payout_units IS NULL))),
    CONSTRAINT prediction_position_check3 CHECK (((payout_transaction_id IS NOT NULL) = (COALESCE(payout_units, (0)::bigint) > 0))),
    CONSTRAINT prediction_position_payout_units_check CHECK ((payout_units >= 0)),
    CONSTRAINT prediction_position_side_check CHECK ((side = ANY (ARRAY['yes'::text, 'no'::text]))),
    CONSTRAINT prediction_position_stake_check CHECK ((stake > 0))
);


--
-- Name: promotion_redemption; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.promotion_redemption (
    book_id text NOT NULL,
    campaign_id text NOT NULL,
    checkout_id uuid NOT NULL,
    buyer_id uuid NOT NULL,
    asset_id text NOT NULL,
    discount bigint NOT NULL,
    redeemed_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT promotion_redemption_discount_check CHECK ((discount > 0))
);


--
-- Name: provider_posting_key; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.provider_posting_key (
    provider_namespace text NOT NULL,
    provider_mode text NOT NULL,
    source_kind text NOT NULL,
    source_id text NOT NULL,
    owner text NOT NULL,
    CONSTRAINT provider_posting_key_owner_check CHECK ((owner = ANY (ARRAY['wallet_funding'::text, 'creator_payout'::text]))),
    CONSTRAINT provider_posting_key_provider_mode_check CHECK ((provider_mode = ANY (ARRAY['test'::text, 'live'::text]))),
    CONSTRAINT provider_posting_key_source_kind_check CHECK ((source_kind = ANY (ARRAY['movement'::text, 'refusal'::text])))
);


--
-- Name: reward_credit_issue; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.reward_credit_issue (
    book_id text NOT NULL,
    program_id text NOT NULL,
    action_id uuid NOT NULL,
    source_event_id text NOT NULL,
    account_id uuid NOT NULL,
    asset_id text NOT NULL,
    amount bigint NOT NULL,
    transaction_id uuid NOT NULL,
    CONSTRAINT reward_credit_issue_amount_check CHECK ((amount > 0)),
    CONSTRAINT reward_credit_issue_source_event_id_check CHECK (((char_length(source_event_id) >= 1) AND (char_length(source_event_id) <= 255)))
);


--
-- Name: spot_fill; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.spot_fill (
    book_id text NOT NULL,
    fill_id text NOT NULL,
    instrument_id text NOT NULL,
    maker_order_id text NOT NULL,
    taker_order_id text NOT NULL,
    buyer_id uuid NOT NULL,
    seller_id uuid NOT NULL,
    buyer_hold_id uuid NOT NULL,
    seller_hold_id uuid NOT NULL,
    lots bigint NOT NULL,
    price bigint NOT NULL,
    base_units bigint NOT NULL,
    quote_units bigint NOT NULL,
    buyer_fee_units bigint NOT NULL,
    seller_fee_units bigint NOT NULL,
    due_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    claim_id uuid,
    settled_at timestamp with time zone,
    CONSTRAINT spot_fill_base_units_check CHECK ((base_units > 0)),
    CONSTRAINT spot_fill_buyer_fee_units_check CHECK ((buyer_fee_units >= 0)),
    CONSTRAINT spot_fill_check CHECK (((seller_fee_units >= 0) AND (seller_fee_units <= quote_units))),
    CONSTRAINT spot_fill_check1 CHECK (((maker_order_id <> taker_order_id) AND (buyer_id <> seller_id))),
    CONSTRAINT spot_fill_check2 CHECK ((((quote_units)::numeric + (buyer_fee_units)::numeric) <= ('9223372036854775807'::bigint)::numeric)),
    CONSTRAINT spot_fill_check3 CHECK (((settled_at IS NULL) OR (claim_id IS NOT NULL))),
    CONSTRAINT spot_fill_fill_id_check CHECK (((length(fill_id) >= 1) AND (length(fill_id) <= 255))),
    CONSTRAINT spot_fill_lots_check CHECK ((lots > 0)),
    CONSTRAINT spot_fill_price_check CHECK ((price > 0)),
    CONSTRAINT spot_fill_quote_units_check CHECK ((quote_units > 0))
);


--
-- Name: spot_instrument; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.spot_instrument (
    book_id text NOT NULL,
    instrument_id text NOT NULL,
    policy_version bigint NOT NULL,
    base_asset_id text NOT NULL,
    quote_asset_id text NOT NULL,
    base_units_per_lot bigint NOT NULL,
    quote_units_per_price_tick bigint NOT NULL,
    maker_fee_bps bigint NOT NULL,
    taker_fee_bps bigint NOT NULL,
    fee_account_id uuid NOT NULL,
    revision bigint DEFAULT 0 NOT NULL,
    matching_sequence bigint,
    wake_sequence bigint,
    wake_node text,
    wake_at timestamp with time zone,
    CONSTRAINT spot_instrument_base_units_per_lot_check CHECK ((base_units_per_lot > 0)),
    CONSTRAINT spot_instrument_check CHECK (((matching_sequence > 0) AND (matching_sequence <= revision))),
    CONSTRAINT spot_instrument_check1 CHECK ((base_asset_id <> quote_asset_id)),
    CONSTRAINT spot_instrument_fee_account_id_check CHECK ((fee_account_id <> '00000000-0000-0000-0000-000000000000'::uuid)),
    CONSTRAINT spot_instrument_instrument_id_check CHECK ((instrument_id ~ '^[a-zA-Z0-9_-]{1,64}$'::text)),
    CONSTRAINT spot_instrument_maker_fee_bps_check CHECK (((maker_fee_bps >= 0) AND (maker_fee_bps <= 10000))),
    CONSTRAINT spot_instrument_policy_version_check CHECK ((policy_version > 0)),
    CONSTRAINT spot_instrument_quote_units_per_price_tick_check CHECK ((quote_units_per_price_tick > 0)),
    CONSTRAINT spot_instrument_revision_check CHECK ((revision >= 0)),
    CONSTRAINT spot_instrument_taker_fee_bps_check CHECK (((taker_fee_bps >= 0) AND (taker_fee_bps <= 10000))),
    CONSTRAINT spot_wake_valid CHECK ((((wake_at IS NULL) = (wake_node IS NULL)) AND ((wake_node IS NULL) OR (wake_sequence IS NOT NULL)) AND ((wake_sequence IS NULL) OR ((wake_sequence >= 1) AND (wake_sequence <= revision)))))
);


--
-- Name: spot_match_step; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.spot_match_step (
    book_id text NOT NULL,
    instrument_id text NOT NULL,
    from_revision bigint NOT NULL,
    order_id text NOT NULL,
    status text NOT NULL,
    fill_ids text[] NOT NULL,
    CONSTRAINT spot_match_step_fill_ids_check CHECK ((cardinality(fill_ids) <= 32)),
    CONSTRAINT spot_match_step_from_revision_check CHECK ((from_revision > 0)),
    CONSTRAINT spot_match_step_status_check CHECK ((status = ANY (ARRAY['matching'::text, 'resting'::text, 'filled'::text, 'cancelled'::text])))
);


--
-- Name: spot_order; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.spot_order (
    book_id text NOT NULL,
    instrument_id text NOT NULL,
    order_id text NOT NULL,
    account_id uuid NOT NULL,
    sequence bigint NOT NULL,
    side text NOT NULL,
    price bigint NOT NULL,
    lots bigint NOT NULL,
    remaining_lots bigint NOT NULL,
    status text NOT NULL,
    reservation_id uuid NOT NULL,
    reserved_units_per_lot bigint NOT NULL,
    CONSTRAINT spot_order_check CHECK (((remaining_lots >= 0) AND (remaining_lots <= lots))),
    CONSTRAINT spot_order_check1 CHECK (((status = 'filled'::text) = (remaining_lots = 0))),
    CONSTRAINT spot_order_lots_check CHECK ((lots > 0)),
    CONSTRAINT spot_order_order_id_check CHECK ((order_id ~ '^[a-zA-Z0-9_-]{1,64}$'::text)),
    CONSTRAINT spot_order_price_check CHECK ((price > 0)),
    CONSTRAINT spot_order_reserved_units_per_lot_check CHECK ((reserved_units_per_lot > 0)),
    CONSTRAINT spot_order_sequence_check CHECK ((sequence > 0)),
    CONSTRAINT spot_order_side_check CHECK ((side = ANY (ARRAY['buy'::text, 'sell'::text]))),
    CONSTRAINT spot_order_status_check CHECK ((status = ANY (ARRAY['matching'::text, 'resting'::text, 'filled'::text, 'cancelled'::text])))
);


--
-- Name: spot_price_level; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.spot_price_level (
    book_id text NOT NULL,
    instrument_id text NOT NULL,
    side text NOT NULL,
    price bigint NOT NULL,
    remaining_lots numeric(38,0) NOT NULL,
    CONSTRAINT spot_price_level_price_check CHECK ((price > 0)),
    CONSTRAINT spot_price_level_remaining_lots_check CHECK ((remaining_lots > (0)::numeric)),
    CONSTRAINT spot_price_level_side_check CHECK ((side = ANY (ARRAY['buy'::text, 'sell'::text])))
);


--
-- Name: spot_settlement; Type: TABLE; Schema: economy; Owner: -
--

CREATE TABLE economy.spot_settlement (
    book_id text NOT NULL,
    fill_id text NOT NULL,
    digest bytea NOT NULL,
    base_asset_id text NOT NULL,
    base_transaction_id uuid NOT NULL,
    quote_asset_id text NOT NULL,
    quote_transaction_id uuid NOT NULL,
    CONSTRAINT spot_settlement_check CHECK ((base_asset_id <> quote_asset_id)),
    CONSTRAINT spot_settlement_digest_check CHECK ((octet_length(digest) = 32)),
    CONSTRAINT spot_settlement_fill_id_check CHECK (((char_length(fill_id) >= 1) AND (char_length(fill_id) <= 255)))
);


--
-- Name: asset asset_inventory_key; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.asset
    ADD CONSTRAINT asset_inventory_key UNIQUE (book_id, asset_id, inventory);


--
-- Name: asset asset_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.asset
    ADD CONSTRAINT asset_pkey PRIMARY KEY (book_id, asset_id);


--
-- Name: asset_program asset_program_book_id_asset_id_program_id_key; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.asset_program
    ADD CONSTRAINT asset_program_book_id_asset_id_program_id_key UNIQUE (book_id, asset_id, program_id);


--
-- Name: asset_program asset_program_book_id_program_id_version_key; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.asset_program
    ADD CONSTRAINT asset_program_book_id_program_id_version_key UNIQUE (book_id, program_id, version);


--
-- Name: asset_program_expiry asset_program_expiry_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.asset_program_expiry
    ADD CONSTRAINT asset_program_expiry_pkey PRIMARY KEY (book_id, asset_id);


--
-- Name: asset_program asset_program_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.asset_program
    ADD CONSTRAINT asset_program_pkey PRIMARY KEY (book_id, asset_id);


--
-- Name: asset_program_recipient asset_program_recipient_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.asset_program_recipient
    ADD CONSTRAINT asset_program_recipient_pkey PRIMARY KEY (book_id, asset_id, account_id);


--
-- Name: asset_program_source asset_program_source_book_id_asset_id_transaction_id_key; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.asset_program_source
    ADD CONSTRAINT asset_program_source_book_id_asset_id_transaction_id_key UNIQUE (book_id, asset_id, transaction_id);


--
-- Name: asset_program_source asset_program_source_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.asset_program_source
    ADD CONSTRAINT asset_program_source_pkey PRIMARY KEY (book_id, program_id, kind, source_reference);


--
-- Name: auction_bid auction_bid_book_id_item_home_id_auction_id_accepted_sequen_key; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.auction_bid
    ADD CONSTRAINT auction_bid_book_id_item_home_id_auction_id_accepted_sequen_key UNIQUE (book_id, item_home_id, auction_id, accepted_sequence);


--
-- Name: auction_bid auction_bid_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.auction_bid
    ADD CONSTRAINT auction_bid_pkey PRIMARY KEY (book_id, item_home_id, auction_id, bid_id);


--
-- Name: auction_command auction_command_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.auction_command
    ADD CONSTRAINT auction_command_pkey PRIMARY KEY (book_id, item_home_id, actor_id, kind, operation_id);


--
-- Name: auction auction_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.auction
    ADD CONSTRAINT auction_pkey PRIMARY KEY (book_id, item_home_id, auction_id);


--
-- Name: command_receipt command_receipt_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.command_receipt
    ADD CONSTRAINT command_receipt_pkey PRIMARY KEY (book_id, origin_id, namespace, operation_id);


--
-- Name: commerce_evidence_receipt commerce_evidence_receipt_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.commerce_evidence_receipt
    ADD CONSTRAINT commerce_evidence_receipt_pkey PRIMARY KEY (provider_namespace, provider_mode, movement_id);


--
-- Name: creator_payout creator_payout_book_id_asset_id_reserve_transaction_id_key; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.creator_payout
    ADD CONSTRAINT creator_payout_book_id_asset_id_reserve_transaction_id_key UNIQUE (book_id, asset_id, reserve_transaction_id);


--
-- Name: creator_payout creator_payout_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.creator_payout
    ADD CONSTRAINT creator_payout_pkey PRIMARY KEY (book_id, payout_id);


--
-- Name: creator_posting creator_posting_book_id_asset_id_transaction_id_key; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.creator_posting
    ADD CONSTRAINT creator_posting_book_id_asset_id_transaction_id_key UNIQUE (book_id, asset_id, transaction_id);


--
-- Name: creator_posting creator_posting_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.creator_posting
    ADD CONSTRAINT creator_posting_pkey PRIMARY KEY (source_namespace, source_mode, source_kind, source_id);


--
-- Name: entry entry_book_id_asset_id_transaction_id_account_id_key; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.entry
    ADD CONSTRAINT entry_book_id_asset_id_transaction_id_account_id_key UNIQUE (book_id, asset_id, transaction_id, account_id);


--
-- Name: entry entry_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.entry
    ADD CONSTRAINT entry_pkey PRIMARY KEY (book_id, asset_id, account_id, "position");


--
-- Name: funding_control_account funding_control_account_book_id_asset_id_account_id_key; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.funding_control_account
    ADD CONSTRAINT funding_control_account_book_id_asset_id_account_id_key UNIQUE (book_id, asset_id, account_id);


--
-- Name: funding_control_account funding_control_account_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.funding_control_account
    ADD CONSTRAINT funding_control_account_pkey PRIMARY KEY (book_id, asset_id, account_role, reference);


--
-- Name: funding_dispatch funding_dispatch_attempt_id_key; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.funding_dispatch
    ADD CONSTRAINT funding_dispatch_attempt_id_key UNIQUE (attempt_id);


--
-- Name: funding_dispatch_claim funding_dispatch_claim_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.funding_dispatch_claim
    ADD CONSTRAINT funding_dispatch_claim_pkey PRIMARY KEY (book_id, intent_id, claim_id);


--
-- Name: funding_dispatch funding_dispatch_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.funding_dispatch
    ADD CONSTRAINT funding_dispatch_pkey PRIMARY KEY (book_id, intent_id);


--
-- Name: funding_evidence funding_evidence_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.funding_evidence
    ADD CONSTRAINT funding_evidence_pkey PRIMARY KEY (provider_namespace, provider_mode, source_kind, source_id);


--
-- Name: funding_intent funding_intent_book_id_intent_id_provider_namespace_provide_key; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.funding_intent
    ADD CONSTRAINT funding_intent_book_id_intent_id_provider_namespace_provide_key UNIQUE (book_id, intent_id, provider_namespace, provider_mode);


--
-- Name: funding_intent funding_intent_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.funding_intent
    ADD CONSTRAINT funding_intent_pkey PRIMARY KEY (book_id, intent_id);


--
-- Name: funding_posting funding_posting_book_id_asset_id_transaction_id_key; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.funding_posting
    ADD CONSTRAINT funding_posting_book_id_asset_id_transaction_id_key UNIQUE (book_id, asset_id, transaction_id);


--
-- Name: funding_posting funding_posting_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.funding_posting
    ADD CONSTRAINT funding_posting_pkey PRIMARY KEY (provider_namespace, provider_mode, source_kind, source_id);


--
-- Name: hold_allocation hold_allocation_book_id_asset_id_allocation_transaction_id_key; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.hold_allocation
    ADD CONSTRAINT hold_allocation_book_id_asset_id_allocation_transaction_id_key UNIQUE (book_id, asset_id, allocation_transaction_id);


--
-- Name: hold_allocation hold_allocation_book_id_asset_id_terminal_transaction_id_key; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.hold_allocation
    ADD CONSTRAINT hold_allocation_book_id_asset_id_terminal_transaction_id_key UNIQUE (book_id, asset_id, terminal_transaction_id);


--
-- Name: hold_allocation hold_allocation_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.hold_allocation
    ADD CONSTRAINT hold_allocation_pkey PRIMARY KEY (book_id, asset_id, account_id, hold_id, purpose, reference);


--
-- Name: hold hold_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.hold
    ADD CONSTRAINT hold_pkey PRIMARY KEY (book_id, asset_id, account_id, hold_id);


--
-- Name: inference_daily inference_daily_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.inference_daily
    ADD CONSTRAINT inference_daily_pkey PRIMARY KEY (book_id, account_id, asset_id, reserved_day);


--
-- Name: inference inference_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.inference
    ADD CONSTRAINT inference_pkey PRIMARY KEY (book_id, quote_id);


--
-- Name: inference_price inference_price_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.inference_price
    ADD CONSTRAINT inference_price_pkey PRIMARY KEY (book_id, price_version);


--
-- Name: journal journal_book_id_origin_id_namespace_operation_id_key; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.journal
    ADD CONSTRAINT journal_book_id_origin_id_namespace_operation_id_key UNIQUE (book_id, origin_id, namespace, operation_id);


--
-- Name: journal journal_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.journal
    ADD CONSTRAINT journal_pkey PRIMARY KEY (book_id, asset_id, transaction_id);


--
-- Name: market_funds_receipt market_funds_receipt_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.market_funds_receipt
    ADD CONSTRAINT market_funds_receipt_pkey PRIMARY KEY (book_id, instruction_id);


--
-- Name: market_funds_trade market_funds_trade_book_id_escrow_id_key; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.market_funds_trade
    ADD CONSTRAINT market_funds_trade_book_id_escrow_id_key UNIQUE (book_id, escrow_id);


--
-- Name: market_funds_trade market_funds_trade_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.market_funds_trade
    ADD CONSTRAINT market_funds_trade_pkey PRIMARY KEY (book_id, trade_id);


--
-- Name: market_item_listing market_item_listing_home_id_item_id_reservation_id_key; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.market_item_listing
    ADD CONSTRAINT market_item_listing_home_id_item_id_reservation_id_key UNIQUE (home_id, item_id, reservation_id);


--
-- Name: market_item_listing market_item_listing_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.market_item_listing
    ADD CONSTRAINT market_item_listing_pkey PRIMARY KEY (home_id, book_id, listing_id);


--
-- Name: market_item market_item_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.market_item
    ADD CONSTRAINT market_item_pkey PRIMARY KEY (home_id, item_id);


--
-- Name: market_item_receipt market_item_receipt_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.market_item_receipt
    ADD CONSTRAINT market_item_receipt_pkey PRIMARY KEY (home_id, book_id, instruction_id);


--
-- Name: market_item_trade market_item_trade_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.market_item_trade
    ADD CONSTRAINT market_item_trade_pkey PRIMARY KEY (home_id, book_id, trade_id);


--
-- Name: market_listing market_listing_book_id_item_home_id_item_id_reservation_id_key; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.market_listing
    ADD CONSTRAINT market_listing_book_id_item_home_id_item_id_reservation_id_key UNIQUE (book_id, item_home_id, item_id, reservation_id);


--
-- Name: market_listing market_listing_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.market_listing
    ADD CONSTRAINT market_listing_pkey PRIMARY KEY (book_id, listing_id);


--
-- Name: market_repair_request market_repair_request_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.market_repair_request
    ADD CONSTRAINT market_repair_request_pkey PRIMARY KEY (transaction_id);


--
-- Name: market_trade market_trade_book_id_listing_id_key; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.market_trade
    ADD CONSTRAINT market_trade_book_id_listing_id_key UNIQUE (book_id, listing_id);


--
-- Name: market_trade market_trade_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.market_trade
    ADD CONSTRAINT market_trade_pkey PRIMARY KEY (book_id, trade_id);


--
-- Name: market_work market_work_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.market_work
    ADD CONSTRAINT market_work_pkey PRIMARY KEY (book_id, instruction_id);


--
-- Name: owner_page owner_page_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.owner_page
    ADD CONSTRAINT owner_page_pkey PRIMARY KEY (book_id, lane, scope);


--
-- Name: pending_deposit pending_deposit_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.pending_deposit
    ADD CONSTRAINT pending_deposit_pkey PRIMARY KEY (book_id, asset_id, wallet_id);


--
-- Name: position position_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy."position"
    ADD CONSTRAINT position_pkey PRIMARY KEY (book_id, asset_id, account_id);


--
-- Name: prediction_market prediction_market_book_id_market_id_asset_id_key; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.prediction_market
    ADD CONSTRAINT prediction_market_book_id_market_id_asset_id_key UNIQUE (book_id, market_id, asset_id);


--
-- Name: prediction_market prediction_market_book_id_resolution_id_key; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.prediction_market
    ADD CONSTRAINT prediction_market_book_id_resolution_id_key UNIQUE (book_id, resolution_id);


--
-- Name: prediction_market prediction_market_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.prediction_market
    ADD CONSTRAINT prediction_market_pkey PRIMARY KEY (book_id, market_id);


--
-- Name: prediction_observation prediction_observation_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.prediction_observation
    ADD CONSTRAINT prediction_observation_pkey PRIMARY KEY (book_id, market_id, observation_id);


--
-- Name: prediction_order prediction_order_book_id_market_id_account_id_key; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.prediction_order
    ADD CONSTRAINT prediction_order_book_id_market_id_account_id_key UNIQUE (book_id, market_id, account_id);


--
-- Name: prediction_order prediction_order_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.prediction_order
    ADD CONSTRAINT prediction_order_pkey PRIMARY KEY (book_id, market_id, side);


--
-- Name: prediction_position prediction_position_book_id_asset_id_allocation_transaction_key; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.prediction_position
    ADD CONSTRAINT prediction_position_book_id_asset_id_allocation_transaction_key UNIQUE (book_id, asset_id, allocation_transaction_id);


--
-- Name: prediction_position prediction_position_book_id_asset_id_payout_transaction_id_key; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.prediction_position
    ADD CONSTRAINT prediction_position_book_id_asset_id_payout_transaction_id_key UNIQUE (book_id, asset_id, payout_transaction_id);


--
-- Name: prediction_position prediction_position_book_id_asset_id_terminal_transaction_i_key; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.prediction_position
    ADD CONSTRAINT prediction_position_book_id_asset_id_terminal_transaction_i_key UNIQUE (book_id, asset_id, terminal_transaction_id);


--
-- Name: prediction_position prediction_position_book_id_market_id_account_id_key; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.prediction_position
    ADD CONSTRAINT prediction_position_book_id_market_id_account_id_key UNIQUE (book_id, market_id, account_id);


--
-- Name: prediction_position prediction_position_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.prediction_position
    ADD CONSTRAINT prediction_position_pkey PRIMARY KEY (book_id, market_id, side);


--
-- Name: promotion_redemption promotion_redemption_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.promotion_redemption
    ADD CONSTRAINT promotion_redemption_pkey PRIMARY KEY (book_id, campaign_id, checkout_id);


--
-- Name: provider_posting_key provider_posting_key_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.provider_posting_key
    ADD CONSTRAINT provider_posting_key_pkey PRIMARY KEY (provider_namespace, provider_mode, source_kind, source_id);


--
-- Name: reward_credit_issue reward_credit_issue_book_id_program_id_source_event_id_key; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.reward_credit_issue
    ADD CONSTRAINT reward_credit_issue_book_id_program_id_source_event_id_key UNIQUE (book_id, program_id, source_event_id);


--
-- Name: reward_credit_issue reward_credit_issue_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.reward_credit_issue
    ADD CONSTRAINT reward_credit_issue_pkey PRIMARY KEY (book_id, program_id, action_id);


--
-- Name: spot_fill spot_fill_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.spot_fill
    ADD CONSTRAINT spot_fill_pkey PRIMARY KEY (book_id, fill_id);


--
-- Name: spot_instrument spot_instrument_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.spot_instrument
    ADD CONSTRAINT spot_instrument_pkey PRIMARY KEY (book_id, instrument_id);


--
-- Name: spot_match_step spot_match_step_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.spot_match_step
    ADD CONSTRAINT spot_match_step_pkey PRIMARY KEY (book_id, instrument_id, from_revision);


--
-- Name: spot_order spot_order_book_id_instrument_id_sequence_key; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.spot_order
    ADD CONSTRAINT spot_order_book_id_instrument_id_sequence_key UNIQUE (book_id, instrument_id, sequence);


--
-- Name: spot_order spot_order_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.spot_order
    ADD CONSTRAINT spot_order_pkey PRIMARY KEY (book_id, instrument_id, order_id);


--
-- Name: spot_price_level spot_price_level_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.spot_price_level
    ADD CONSTRAINT spot_price_level_pkey PRIMARY KEY (book_id, instrument_id, side, price);


--
-- Name: spot_settlement spot_settlement_pkey; Type: CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.spot_settlement
    ADD CONSTRAINT spot_settlement_pkey PRIMARY KEY (book_id, fill_id);


--
-- Name: asset_market_payment_page; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX asset_market_payment_page ON economy.asset USING btree (book_id, asset_id) WHERE transferable;


--
-- Name: asset_program_expiry_cursor; Type: INDEX; Schema: economy; Owner: -
--

CREATE UNIQUE INDEX asset_program_expiry_cursor ON economy.asset_program_recipient USING btree (book_id) WHERE expiry_cursor;


--
-- Name: asset_program_expiry_ready_idx; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX asset_program_expiry_ready_idx ON economy.asset_program_expiry USING btree (book_id, expires_at, asset_id) WHERE (retired_at IS NULL);


--
-- Name: auction_bid_one_latest; Type: INDEX; Schema: economy; Owner: -
--

CREATE UNIQUE INDEX auction_bid_one_latest ON economy.auction_bid USING btree (book_id, item_home_id, auction_id, bidder_id) WHERE (state <> 'replaced'::text);


--
-- Name: auction_bid_participant_page; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX auction_bid_participant_page ON economy.auction_bid USING btree (book_id, item_home_id, bidder_id, closes_at, auction_id) WHERE (state <> 'replaced'::text);


--
-- Name: auction_bid_rank; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX auction_bid_rank ON economy.auction_bid USING btree (book_id, item_home_id, auction_id, ((- amount)), accepted_sequence) WHERE (state = 'active'::text);


--
-- Name: auction_bid_refund; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX auction_bid_refund ON economy.auction_bid USING btree (book_id, item_home_id, auction_id, accepted_sequence) WHERE (state = 'active'::text);


--
-- Name: auction_effects_ready; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX auction_effects_ready ON economy.auction USING btree (book_id, item_home_id, decided_at, auction_id) WHERE (refunds_pending OR custody_pending);


--
-- Name: auction_open_due; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX auction_open_due ON economy.auction USING btree (book_id, item_home_id, closes_at, auction_id) WHERE (state = 'open'::text);


--
-- Name: auction_seller_page; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX auction_seller_page ON economy.auction USING btree (book_id, item_home_id, seller_id, closes_at, auction_id);


--
-- Name: funding_dispatch_due_idx; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX funding_dispatch_due_idx ON economy.funding_dispatch USING btree (book_id, due_at, intent_id) WHERE (closed_at IS NULL);


--
-- Name: funding_dispatch_test_due_idx; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX funding_dispatch_test_due_idx ON economy.funding_dispatch USING btree (book_id, test_lane, due_at, intent_id) WHERE ((closed_at IS NULL) AND (test_lane IS NOT NULL));


--
-- Name: hold_due_idx; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX hold_due_idx ON economy.hold USING btree (book_id, expires_at, asset_id, account_id, hold_id) WHERE (remaining > allocated);


--
-- Name: inference_command; Type: INDEX; Schema: economy; Owner: -
--

CREATE UNIQUE INDEX inference_command ON economy.inference USING btree (book_id, account_id, command_hash) WHERE (command_hash IS NOT NULL);


--
-- Name: inference_evidence; Type: INDEX; Schema: economy; Owner: -
--

CREATE UNIQUE INDEX inference_evidence ON economy.inference USING btree (book_id, evidence_id) WHERE (evidence_id IS NOT NULL);


--
-- Name: inference_expiry; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX inference_expiry ON economy.inference USING btree (book_id, expires_at, quote_id) WHERE (status = 'quoted'::text);


--
-- Name: inference_history; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX inference_history ON economy.inference USING btree (book_id, account_id, reserved_at DESC, quote_id DESC) WHERE (reserved_at IS NOT NULL);


--
-- Name: inference_review_queue; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX inference_review_queue ON economy.inference USING btree (book_id, review_at, quote_id) WHERE (status = ANY (ARRAY['reserved'::text, 'uncertain'::text]));


--
-- Name: market_delivered_generation; Type: INDEX; Schema: economy; Owner: -
--

CREATE UNIQUE INDEX market_delivered_generation ON economy.market_item_listing USING btree (home_id, item_id, generation) WHERE (phase = 'delivered'::text);


--
-- Name: market_item_holder_page; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX market_item_holder_page ON economy.market_item USING btree (home_id, holder_id, item_id);


--
-- Name: market_item_release_decision; Type: INDEX; Schema: economy; Owner: -
--

CREATE UNIQUE INDEX market_item_release_decision ON economy.market_item USING btree (home_id, ((release_source ->> 'decisionId'::text))) WHERE (release_source IS NOT NULL);


--
-- Name: market_listing_open_expiry_idx; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX market_listing_open_expiry_idx ON economy.market_listing USING btree (book_id, item_home_id, (((payload #>> '{expiresAt,$marketInteger}'::text[]))::bigint), listing_id) WHERE ((payload ->> 'status'::text) = 'open'::text);


--
-- Name: market_one_active_item_listing; Type: INDEX; Schema: economy; Owner: -
--

CREATE UNIQUE INDEX market_one_active_item_listing ON economy.market_item_listing USING btree (home_id, item_id) WHERE (phase = ANY (ARRAY['reserved'::text, 'prepared'::text, 'fenced'::text]));


--
-- Name: market_repair_ready_idx; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX market_repair_ready_idx ON economy.market_repair_request USING btree (book_id, node, item_home_id, available_at, transaction_id) WHERE (finished_at IS NULL);


--
-- Name: market_trade_buyer_history_idx; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX market_trade_buyer_history_idx ON economy.market_trade USING btree (book_id, ((payload #>> '{terms,item,homeId}'::text[])), ((payload #>> '{buyer,buyerId}'::text[])), (((payload #>> '{buyer,startedAt,$marketInteger}'::text[]))::bigint) DESC, trade_id DESC);


--
-- Name: market_trade_pending_decision; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX market_trade_pending_decision ON economy.market_trade USING btree (book_id, prepare_until, trade_id) WHERE decision_pending;


--
-- Name: market_trade_prepared_decision; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX market_trade_prepared_decision ON economy.market_trade USING btree (book_id, prepare_until, trade_id) WHERE (decision_pending AND prepared);


--
-- Name: market_trade_seller_history_idx; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX market_trade_seller_history_idx ON economy.market_trade USING btree (book_id, ((payload #>> '{terms,item,homeId}'::text[])), ((payload #>> '{terms,item,holderId}'::text[])), (((payload #>> '{buyer,startedAt,$marketInteger}'::text[]))::bigint) DESC, trade_id DESC);


--
-- Name: market_work_by_trade; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX market_work_by_trade ON economy.market_work USING btree (book_id, trade_id);


--
-- Name: market_work_ready; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX market_work_ready ON economy.market_work USING btree (book_id, owner_kind, owner_id, available_at, instruction_id) WHERE (status = 'pending'::text);


--
-- Name: pending_deposit_wallet_asset_page; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX pending_deposit_wallet_asset_page ON economy.pending_deposit USING btree (book_id, wallet_id, asset_id) WHERE (units > (0)::numeric);


--
-- Name: position_expirable_credit_idx; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX position_expirable_credit_idx ON economy."position" USING btree (book_id, asset_id, account_id) WHERE ((account_role = 'wallet'::text) AND (posted > 0));


--
-- Name: position_inventory_page; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX position_inventory_page ON economy."position" USING btree (book_id, account_id, asset_id) WHERE ((account_role = 'wallet'::text) AND inventory AND (posted > 0));


--
-- Name: position_wallet_asset_page; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX position_wallet_asset_page ON economy."position" USING btree (book_id, account_id, asset_id) WHERE (account_role = 'wallet'::text);


--
-- Name: promotion_by_buyer; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX promotion_by_buyer ON economy.promotion_redemption USING btree (book_id, campaign_id, buyer_id);


--
-- Name: spot_ask_priority; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX spot_ask_priority ON economy.spot_order USING btree (book_id, instrument_id, price, sequence) WHERE ((status = 'resting'::text) AND (side = 'sell'::text));


--
-- Name: spot_bid_priority; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX spot_bid_priority ON economy.spot_order USING btree (book_id, instrument_id, price DESC, sequence) WHERE ((status = 'resting'::text) AND (side = 'buy'::text));


--
-- Name: spot_fill_maker_order; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX spot_fill_maker_order ON economy.spot_fill USING btree (book_id, instrument_id, maker_order_id, fill_id DESC);


--
-- Name: spot_fill_ready; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX spot_fill_ready ON economy.spot_fill USING btree (book_id, due_at, fill_id) WHERE (settled_at IS NULL);


--
-- Name: spot_fill_settled_feed; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX spot_fill_settled_feed ON economy.spot_fill USING btree (book_id, instrument_id, settled_at DESC, fill_id DESC) WHERE (settled_at IS NOT NULL);


--
-- Name: spot_fill_taker_order; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX spot_fill_taker_order ON economy.spot_fill USING btree (book_id, instrument_id, taker_order_id, fill_id DESC);


--
-- Name: spot_matching_ready; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX spot_matching_ready ON economy.spot_instrument USING btree (book_id, instrument_id) WHERE (matching_sequence IS NOT NULL);


--
-- Name: spot_one_matching_order; Type: INDEX; Schema: economy; Owner: -
--

CREATE UNIQUE INDEX spot_one_matching_order ON economy.spot_order USING btree (book_id, instrument_id) WHERE (status = 'matching'::text);


--
-- Name: spot_order_owner_sequence; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX spot_order_owner_sequence ON economy.spot_order USING btree (book_id, account_id, instrument_id, sequence DESC);


--
-- Name: spot_wake_ready; Type: INDEX; Schema: economy; Owner: -
--

CREATE INDEX spot_wake_ready ON economy.spot_instrument USING btree (book_id, wake_node, wake_at, instrument_id) WHERE (wake_at IS NOT NULL);


--
-- Name: asset asset_immutable; Type: TRIGGER; Schema: economy; Owner: -
--

CREATE TRIGGER asset_immutable BEFORE DELETE OR UPDATE ON economy.asset FOR EACH ROW EXECUTE FUNCTION economy.reject_history_edit();


--
-- Name: asset_program asset_program_enqueue_expiry; Type: TRIGGER; Schema: economy; Owner: -
--

CREATE TRIGGER asset_program_enqueue_expiry AFTER INSERT ON economy.asset_program FOR EACH ROW WHEN ((new.expires_at IS NOT NULL)) EXECUTE FUNCTION economy.queue_asset_program_expiry();


--
-- Name: asset_program asset_program_immutable; Type: TRIGGER; Schema: economy; Owner: -
--

CREATE TRIGGER asset_program_immutable BEFORE DELETE OR UPDATE ON economy.asset_program FOR EACH ROW EXECUTE FUNCTION economy.reject_history_edit();


--
-- Name: asset_program_source asset_program_source_immutable; Type: TRIGGER; Schema: economy; Owner: -
--

CREATE TRIGGER asset_program_source_immutable BEFORE DELETE OR UPDATE ON economy.asset_program_source FOR EACH ROW EXECUTE FUNCTION economy.reject_history_edit();


--
-- Name: auction_command auction_command_immutable; Type: TRIGGER; Schema: economy; Owner: -
--

CREATE TRIGGER auction_command_immutable BEFORE DELETE OR UPDATE ON economy.auction_command FOR EACH ROW EXECUTE FUNCTION economy.reject_history_edit();


--
-- Name: commerce_evidence_receipt commerce_evidence_immutable; Type: TRIGGER; Schema: economy; Owner: -
--

CREATE TRIGGER commerce_evidence_immutable BEFORE DELETE OR UPDATE ON economy.commerce_evidence_receipt FOR EACH ROW EXECUTE FUNCTION economy.reject_history_edit();


--
-- Name: creator_posting creator_posting_immutable; Type: TRIGGER; Schema: economy; Owner: -
--

CREATE TRIGGER creator_posting_immutable BEFORE DELETE OR UPDATE ON economy.creator_posting FOR EACH ROW EXECUTE FUNCTION economy.reject_history_edit();


--
-- Name: entry entry_immutable; Type: TRIGGER; Schema: economy; Owner: -
--

CREATE TRIGGER entry_immutable BEFORE DELETE OR UPDATE ON economy.entry FOR EACH ROW EXECUTE FUNCTION economy.reject_history_edit();


--
-- Name: funding_control_account funding_control_account_immutable; Type: TRIGGER; Schema: economy; Owner: -
--

CREATE TRIGGER funding_control_account_immutable BEFORE DELETE OR UPDATE ON economy.funding_control_account FOR EACH ROW EXECUTE FUNCTION economy.reject_history_edit();


--
-- Name: funding_evidence funding_evidence_immutable; Type: TRIGGER; Schema: economy; Owner: -
--

CREATE TRIGGER funding_evidence_immutable BEFORE DELETE OR UPDATE ON economy.funding_evidence FOR EACH ROW EXECUTE FUNCTION economy.reject_history_edit();


--
-- Name: funding_intent funding_intent_pending_deposit; Type: TRIGGER; Schema: economy; Owner: -
--

CREATE TRIGGER funding_intent_pending_deposit AFTER INSERT OR UPDATE OF phase ON economy.funding_intent FOR EACH ROW EXECUTE FUNCTION economy.project_pending_deposit();


--
-- Name: funding_posting funding_posting_evidence_identity; Type: TRIGGER; Schema: economy; Owner: -
--

CREATE TRIGGER funding_posting_evidence_identity BEFORE INSERT ON economy.funding_posting FOR EACH ROW EXECUTE FUNCTION economy.claim_funding_posting_key();


--
-- Name: funding_posting funding_posting_immutable; Type: TRIGGER; Schema: economy; Owner: -
--

CREATE TRIGGER funding_posting_immutable BEFORE DELETE OR UPDATE ON economy.funding_posting FOR EACH ROW EXECUTE FUNCTION economy.reject_history_edit();


--
-- Name: inference_price inference_price_immutable; Type: TRIGGER; Schema: economy; Owner: -
--

CREATE TRIGGER inference_price_immutable BEFORE DELETE OR UPDATE ON economy.inference_price FOR EACH ROW EXECUTE FUNCTION economy.reject_history_edit();


--
-- Name: inference inference_receipt_immutable; Type: TRIGGER; Schema: economy; Owner: -
--

CREATE TRIGGER inference_receipt_immutable BEFORE UPDATE ON economy.inference FOR EACH ROW WHEN ((old.resolved_at IS NOT NULL)) EXECUTE FUNCTION economy.reject_history_edit();


--
-- Name: inference inference_reservation_immutable; Type: TRIGGER; Schema: economy; Owner: -
--

CREATE TRIGGER inference_reservation_immutable BEFORE DELETE OR UPDATE OF command_hash, reserved_at ON economy.inference FOR EACH ROW WHEN ((old.command_hash IS NOT NULL)) EXECUTE FUNCTION economy.reject_history_edit();


--
-- Name: inference inference_terms_immutable; Type: TRIGGER; Schema: economy; Owner: -
--

CREATE TRIGGER inference_terms_immutable BEFORE UPDATE OF book_id, quote_id, account_id, purpose, request_hash, price_version, max_input_tokens, max_output_tokens, maximum, expires_at ON economy.inference FOR EACH ROW EXECUTE FUNCTION economy.reject_history_edit();


--
-- Name: journal journal_immutable; Type: TRIGGER; Schema: economy; Owner: -
--

CREATE TRIGGER journal_immutable BEFORE DELETE OR UPDATE ON economy.journal FOR EACH ROW EXECUTE FUNCTION economy.reject_history_edit();


--
-- Name: market_funds_receipt market_funds_receipt_immutable; Type: TRIGGER; Schema: economy; Owner: -
--

CREATE TRIGGER market_funds_receipt_immutable BEFORE DELETE OR UPDATE ON economy.market_funds_receipt FOR EACH ROW EXECUTE FUNCTION economy.reject_history_edit();


--
-- Name: market_item_receipt market_item_receipt_immutable; Type: TRIGGER; Schema: economy; Owner: -
--

CREATE TRIGGER market_item_receipt_immutable BEFORE DELETE OR UPDATE ON economy.market_item_receipt FOR EACH ROW EXECUTE FUNCTION economy.reject_history_edit();


--
-- Name: market_item market_item_release_source_immutable; Type: TRIGGER; Schema: economy; Owner: -
--

CREATE TRIGGER market_item_release_source_immutable BEFORE UPDATE ON economy.market_item FOR EACH ROW WHEN (((old.release_source IS DISTINCT FROM new.release_source) OR ((old.release_source IS NOT NULL) AND (old.initial_holder_id IS DISTINCT FROM new.initial_holder_id)))) EXECUTE FUNCTION economy.reject_history_edit();


--
-- Name: provider_posting_key provider_posting_key_immutable; Type: TRIGGER; Schema: economy; Owner: -
--

CREATE TRIGGER provider_posting_key_immutable BEFORE DELETE OR UPDATE ON economy.provider_posting_key FOR EACH ROW EXECUTE FUNCTION economy.reject_history_edit();


--
-- Name: command_receipt receipt_immutable; Type: TRIGGER; Schema: economy; Owner: -
--

CREATE TRIGGER receipt_immutable BEFORE DELETE OR UPDATE ON economy.command_receipt FOR EACH ROW EXECUTE FUNCTION economy.reject_history_edit();


--
-- Name: reward_credit_issue reward_credit_issue_immutable; Type: TRIGGER; Schema: economy; Owner: -
--

CREATE TRIGGER reward_credit_issue_immutable BEFORE DELETE OR UPDATE ON economy.reward_credit_issue FOR EACH ROW EXECUTE FUNCTION economy.reject_history_edit();


--
-- Name: spot_fill spot_fill_terms_immutable; Type: TRIGGER; Schema: economy; Owner: -
--

CREATE TRIGGER spot_fill_terms_immutable BEFORE DELETE OR UPDATE OF book_id, fill_id, instrument_id, maker_order_id, taker_order_id, buyer_id, seller_id, buyer_hold_id, seller_hold_id, lots, price, base_units, quote_units, buyer_fee_units, seller_fee_units ON economy.spot_fill FOR EACH ROW EXECUTE FUNCTION economy.reject_history_edit();


--
-- Name: spot_instrument spot_instrument_terms_immutable; Type: TRIGGER; Schema: economy; Owner: -
--

CREATE TRIGGER spot_instrument_terms_immutable BEFORE DELETE OR UPDATE OF book_id, instrument_id, policy_version, base_asset_id, quote_asset_id, base_units_per_lot, quote_units_per_price_tick, maker_fee_bps, taker_fee_bps, fee_account_id ON economy.spot_instrument FOR EACH ROW EXECUTE FUNCTION economy.reject_history_edit();


--
-- Name: spot_match_step spot_match_step_immutable; Type: TRIGGER; Schema: economy; Owner: -
--

CREATE TRIGGER spot_match_step_immutable BEFORE DELETE OR UPDATE ON economy.spot_match_step FOR EACH ROW EXECUTE FUNCTION economy.reject_history_edit();


--
-- Name: spot_order spot_order_price_level; Type: TRIGGER; Schema: economy; Owner: -
--

CREATE TRIGGER spot_order_price_level AFTER INSERT OR UPDATE OF remaining_lots, status ON economy.spot_order FOR EACH ROW EXECUTE FUNCTION economy.refresh_spot_price_level();


--
-- Name: spot_order spot_order_terms_immutable; Type: TRIGGER; Schema: economy; Owner: -
--

CREATE TRIGGER spot_order_terms_immutable BEFORE DELETE OR UPDATE OF book_id, instrument_id, order_id, account_id, sequence, side, price, lots, reservation_id, reserved_units_per_lot ON economy.spot_order FOR EACH ROW EXECUTE FUNCTION economy.reject_history_edit();


--
-- Name: spot_settlement spot_settlement_immutable; Type: TRIGGER; Schema: economy; Owner: -
--

CREATE TRIGGER spot_settlement_immutable BEFORE DELETE OR UPDATE ON economy.spot_settlement FOR EACH ROW EXECUTE FUNCTION economy.reject_history_edit();


--
-- Name: asset_program asset_program_book_id_asset_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.asset_program
    ADD CONSTRAINT asset_program_book_id_asset_id_fkey FOREIGN KEY (book_id, asset_id) REFERENCES economy.asset(book_id, asset_id);


--
-- Name: asset_program_expiry asset_program_expiry_book_id_asset_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.asset_program_expiry
    ADD CONSTRAINT asset_program_expiry_book_id_asset_id_fkey FOREIGN KEY (book_id, asset_id) REFERENCES economy.asset_program(book_id, asset_id);


--
-- Name: asset_program_recipient asset_program_recipient_book_id_asset_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.asset_program_recipient
    ADD CONSTRAINT asset_program_recipient_book_id_asset_id_fkey FOREIGN KEY (book_id, asset_id) REFERENCES economy.asset_program(book_id, asset_id);


--
-- Name: asset_program_source asset_program_source_book_id_asset_id_program_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.asset_program_source
    ADD CONSTRAINT asset_program_source_book_id_asset_id_program_id_fkey FOREIGN KEY (book_id, asset_id, program_id) REFERENCES economy.asset_program(book_id, asset_id, program_id);


--
-- Name: asset_program_source asset_program_source_book_id_asset_id_transaction_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.asset_program_source
    ADD CONSTRAINT asset_program_source_book_id_asset_id_transaction_id_fkey FOREIGN KEY (book_id, asset_id, transaction_id) REFERENCES economy.journal(book_id, asset_id, transaction_id);


--
-- Name: auction_bid auction_bid_book_id_item_home_id_auction_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.auction_bid
    ADD CONSTRAINT auction_bid_book_id_item_home_id_auction_id_fkey FOREIGN KEY (book_id, item_home_id, auction_id) REFERENCES economy.auction(book_id, item_home_id, auction_id);


--
-- Name: auction auction_book_id_asset_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.auction
    ADD CONSTRAINT auction_book_id_asset_id_fkey FOREIGN KEY (book_id, asset_id) REFERENCES economy.asset(book_id, asset_id);


--
-- Name: auction_command auction_command_book_id_item_home_id_auction_id_bid_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.auction_command
    ADD CONSTRAINT auction_command_book_id_item_home_id_auction_id_bid_id_fkey FOREIGN KEY (book_id, item_home_id, auction_id, bid_id) REFERENCES economy.auction_bid(book_id, item_home_id, auction_id, bid_id);


--
-- Name: auction_command auction_command_book_id_item_home_id_auction_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.auction_command
    ADD CONSTRAINT auction_command_book_id_item_home_id_auction_id_fkey FOREIGN KEY (book_id, item_home_id, auction_id) REFERENCES economy.auction(book_id, item_home_id, auction_id);


--
-- Name: auction auction_winning_bid_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.auction
    ADD CONSTRAINT auction_winning_bid_fkey FOREIGN KEY (book_id, item_home_id, auction_id, winning_bid_id) REFERENCES economy.auction_bid(book_id, item_home_id, auction_id, bid_id);


--
-- Name: creator_payout creator_payout_book_id_asset_id_reserve_transaction_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.creator_payout
    ADD CONSTRAINT creator_payout_book_id_asset_id_reserve_transaction_id_fkey FOREIGN KEY (book_id, asset_id, reserve_transaction_id) REFERENCES economy.journal(book_id, asset_id, transaction_id);


--
-- Name: creator_posting creator_posting_book_id_asset_id_transaction_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.creator_posting
    ADD CONSTRAINT creator_posting_book_id_asset_id_transaction_id_fkey FOREIGN KEY (book_id, asset_id, transaction_id) REFERENCES economy.journal(book_id, asset_id, transaction_id);


--
-- Name: creator_posting creator_posting_book_id_payout_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.creator_posting
    ADD CONSTRAINT creator_posting_book_id_payout_id_fkey FOREIGN KEY (book_id, payout_id) REFERENCES economy.creator_payout(book_id, payout_id);


--
-- Name: entry entry_book_id_asset_id_account_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.entry
    ADD CONSTRAINT entry_book_id_asset_id_account_id_fkey FOREIGN KEY (book_id, asset_id, account_id) REFERENCES economy."position"(book_id, asset_id, account_id);


--
-- Name: entry entry_book_id_asset_id_transaction_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.entry
    ADD CONSTRAINT entry_book_id_asset_id_transaction_id_fkey FOREIGN KEY (book_id, asset_id, transaction_id) REFERENCES economy.journal(book_id, asset_id, transaction_id);


--
-- Name: funding_control_account funding_control_account_book_id_asset_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.funding_control_account
    ADD CONSTRAINT funding_control_account_book_id_asset_id_fkey FOREIGN KEY (book_id, asset_id) REFERENCES economy.asset(book_id, asset_id);


--
-- Name: funding_dispatch funding_dispatch_active_claim_fk; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.funding_dispatch
    ADD CONSTRAINT funding_dispatch_active_claim_fk FOREIGN KEY (book_id, intent_id, active_claim_id) REFERENCES economy.funding_dispatch_claim(book_id, intent_id, claim_id);


--
-- Name: funding_dispatch funding_dispatch_book_id_intent_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.funding_dispatch
    ADD CONSTRAINT funding_dispatch_book_id_intent_id_fkey FOREIGN KEY (book_id, intent_id) REFERENCES economy.funding_intent(book_id, intent_id);


--
-- Name: funding_dispatch_claim funding_dispatch_claim_book_id_intent_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.funding_dispatch_claim
    ADD CONSTRAINT funding_dispatch_claim_book_id_intent_id_fkey FOREIGN KEY (book_id, intent_id) REFERENCES economy.funding_dispatch(book_id, intent_id);


--
-- Name: funding_evidence funding_evidence_book_id_intent_id_provider_namespace_prov_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.funding_evidence
    ADD CONSTRAINT funding_evidence_book_id_intent_id_provider_namespace_prov_fkey FOREIGN KEY (book_id, intent_id, provider_namespace, provider_mode) REFERENCES economy.funding_intent(book_id, intent_id, provider_namespace, provider_mode);


--
-- Name: funding_intent funding_intent_book_id_asset_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.funding_intent
    ADD CONSTRAINT funding_intent_book_id_asset_id_fkey FOREIGN KEY (book_id, asset_id) REFERENCES economy.asset(book_id, asset_id);


--
-- Name: funding_posting funding_posting_book_id_asset_id_transaction_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.funding_posting
    ADD CONSTRAINT funding_posting_book_id_asset_id_transaction_id_fkey FOREIGN KEY (book_id, asset_id, transaction_id) REFERENCES economy.journal(book_id, asset_id, transaction_id);


--
-- Name: funding_posting funding_posting_provider_namespace_provider_mode_source_ki_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.funding_posting
    ADD CONSTRAINT funding_posting_provider_namespace_provider_mode_source_ki_fkey FOREIGN KEY (provider_namespace, provider_mode, source_kind, source_id) REFERENCES economy.funding_evidence(provider_namespace, provider_mode, source_kind, source_id);


--
-- Name: hold_allocation hold_allocation_book_id_asset_id_account_id_hold_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.hold_allocation
    ADD CONSTRAINT hold_allocation_book_id_asset_id_account_id_hold_id_fkey FOREIGN KEY (book_id, asset_id, account_id, hold_id) REFERENCES economy.hold(book_id, asset_id, account_id, hold_id);


--
-- Name: hold_allocation hold_allocation_book_id_asset_id_allocation_transaction_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.hold_allocation
    ADD CONSTRAINT hold_allocation_book_id_asset_id_allocation_transaction_id_fkey FOREIGN KEY (book_id, asset_id, allocation_transaction_id) REFERENCES economy.journal(book_id, asset_id, transaction_id);


--
-- Name: hold_allocation hold_allocation_book_id_asset_id_terminal_transaction_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.hold_allocation
    ADD CONSTRAINT hold_allocation_book_id_asset_id_terminal_transaction_id_fkey FOREIGN KEY (book_id, asset_id, terminal_transaction_id) REFERENCES economy.journal(book_id, asset_id, transaction_id);


--
-- Name: hold hold_book_id_asset_id_account_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.hold
    ADD CONSTRAINT hold_book_id_asset_id_account_id_fkey FOREIGN KEY (book_id, asset_id, account_id) REFERENCES economy."position"(book_id, asset_id, account_id);


--
-- Name: hold hold_book_id_asset_id_reserve_transaction_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.hold
    ADD CONSTRAINT hold_book_id_asset_id_reserve_transaction_id_fkey FOREIGN KEY (book_id, asset_id, reserve_transaction_id) REFERENCES economy.journal(book_id, asset_id, transaction_id);


--
-- Name: inference inference_book_id_price_version_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.inference
    ADD CONSTRAINT inference_book_id_price_version_fkey FOREIGN KEY (book_id, price_version) REFERENCES economy.inference_price(book_id, price_version);


--
-- Name: inference_daily inference_daily_book_id_asset_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.inference_daily
    ADD CONSTRAINT inference_daily_book_id_asset_id_fkey FOREIGN KEY (book_id, asset_id) REFERENCES economy.asset(book_id, asset_id);


--
-- Name: inference_price inference_price_book_id_asset_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.inference_price
    ADD CONSTRAINT inference_price_book_id_asset_id_fkey FOREIGN KEY (book_id, asset_id) REFERENCES economy.asset(book_id, asset_id);


--
-- Name: journal journal_book_id_asset_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.journal
    ADD CONSTRAINT journal_book_id_asset_id_fkey FOREIGN KEY (book_id, asset_id) REFERENCES economy.asset(book_id, asset_id);


--
-- Name: journal journal_book_id_origin_id_namespace_operation_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.journal
    ADD CONSTRAINT journal_book_id_origin_id_namespace_operation_id_fkey FOREIGN KEY (book_id, origin_id, namespace, operation_id) REFERENCES economy.command_receipt(book_id, origin_id, namespace, operation_id);


--
-- Name: market_funds_receipt market_funds_receipt_book_id_trade_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.market_funds_receipt
    ADD CONSTRAINT market_funds_receipt_book_id_trade_id_fkey FOREIGN KEY (book_id, trade_id) REFERENCES economy.market_funds_trade(book_id, trade_id);


--
-- Name: market_item_listing market_item_listing_home_id_item_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.market_item_listing
    ADD CONSTRAINT market_item_listing_home_id_item_id_fkey FOREIGN KEY (home_id, item_id) REFERENCES economy.market_item(home_id, item_id);


--
-- Name: market_item_trade market_item_trade_home_id_book_id_listing_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.market_item_trade
    ADD CONSTRAINT market_item_trade_home_id_book_id_listing_id_fkey FOREIGN KEY (home_id, book_id, listing_id) REFERENCES economy.market_item_listing(home_id, book_id, listing_id);


--
-- Name: market_repair_request market_repair_request_book_id_trade_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.market_repair_request
    ADD CONSTRAINT market_repair_request_book_id_trade_id_fkey FOREIGN KEY (book_id, trade_id) REFERENCES economy.market_trade(book_id, trade_id);


--
-- Name: market_trade market_trade_book_id_listing_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.market_trade
    ADD CONSTRAINT market_trade_book_id_listing_id_fkey FOREIGN KEY (book_id, listing_id) REFERENCES economy.market_listing(book_id, listing_id);


--
-- Name: market_work market_work_book_id_listing_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.market_work
    ADD CONSTRAINT market_work_book_id_listing_id_fkey FOREIGN KEY (book_id, listing_id) REFERENCES economy.market_listing(book_id, listing_id);


--
-- Name: market_work market_work_book_id_trade_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.market_work
    ADD CONSTRAINT market_work_book_id_trade_id_fkey FOREIGN KEY (book_id, trade_id) REFERENCES economy.market_trade(book_id, trade_id);


--
-- Name: pending_deposit pending_deposit_book_id_asset_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.pending_deposit
    ADD CONSTRAINT pending_deposit_book_id_asset_id_fkey FOREIGN KEY (book_id, asset_id) REFERENCES economy.asset(book_id, asset_id);


--
-- Name: position position_asset_inventory_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy."position"
    ADD CONSTRAINT position_asset_inventory_fkey FOREIGN KEY (book_id, asset_id, inventory) REFERENCES economy.asset(book_id, asset_id, inventory);


--
-- Name: prediction_market prediction_market_book_id_asset_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.prediction_market
    ADD CONSTRAINT prediction_market_book_id_asset_id_fkey FOREIGN KEY (book_id, asset_id) REFERENCES economy.asset(book_id, asset_id);


--
-- Name: prediction_observation prediction_observation_book_id_market_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.prediction_observation
    ADD CONSTRAINT prediction_observation_book_id_market_id_fkey FOREIGN KEY (book_id, market_id) REFERENCES economy.prediction_market(book_id, market_id);


--
-- Name: prediction_order prediction_order_book_id_market_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.prediction_order
    ADD CONSTRAINT prediction_order_book_id_market_id_fkey FOREIGN KEY (book_id, market_id) REFERENCES economy.prediction_market(book_id, market_id);


--
-- Name: prediction_position prediction_position_book_id_asset_id_allocation_transactio_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.prediction_position
    ADD CONSTRAINT prediction_position_book_id_asset_id_allocation_transactio_fkey FOREIGN KEY (book_id, asset_id, allocation_transaction_id) REFERENCES economy.journal(book_id, asset_id, transaction_id);


--
-- Name: prediction_position prediction_position_book_id_asset_id_payout_transaction_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.prediction_position
    ADD CONSTRAINT prediction_position_book_id_asset_id_payout_transaction_id_fkey FOREIGN KEY (book_id, asset_id, payout_transaction_id) REFERENCES economy.journal(book_id, asset_id, transaction_id);


--
-- Name: prediction_position prediction_position_book_id_asset_id_terminal_transaction__fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.prediction_position
    ADD CONSTRAINT prediction_position_book_id_asset_id_terminal_transaction__fkey FOREIGN KEY (book_id, asset_id, terminal_transaction_id) REFERENCES economy.journal(book_id, asset_id, transaction_id);


--
-- Name: prediction_position prediction_position_book_id_market_id_asset_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.prediction_position
    ADD CONSTRAINT prediction_position_book_id_market_id_asset_id_fkey FOREIGN KEY (book_id, market_id, asset_id) REFERENCES economy.prediction_market(book_id, market_id, asset_id);


--
-- Name: reward_credit_issue reward_credit_issue_book_id_asset_id_program_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.reward_credit_issue
    ADD CONSTRAINT reward_credit_issue_book_id_asset_id_program_id_fkey FOREIGN KEY (book_id, asset_id, program_id) REFERENCES economy.asset_program(book_id, asset_id, program_id);


--
-- Name: reward_credit_issue reward_credit_issue_book_id_asset_id_transaction_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.reward_credit_issue
    ADD CONSTRAINT reward_credit_issue_book_id_asset_id_transaction_id_fkey FOREIGN KEY (book_id, asset_id, transaction_id) REFERENCES economy.asset_program_source(book_id, asset_id, transaction_id);


--
-- Name: spot_instrument spot_active_order_exists; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.spot_instrument
    ADD CONSTRAINT spot_active_order_exists FOREIGN KEY (book_id, instrument_id, matching_sequence) REFERENCES economy.spot_order(book_id, instrument_id, sequence);


--
-- Name: spot_fill spot_fill_book_id_instrument_id_maker_order_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.spot_fill
    ADD CONSTRAINT spot_fill_book_id_instrument_id_maker_order_id_fkey FOREIGN KEY (book_id, instrument_id, maker_order_id) REFERENCES economy.spot_order(book_id, instrument_id, order_id);


--
-- Name: spot_fill spot_fill_book_id_instrument_id_taker_order_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.spot_fill
    ADD CONSTRAINT spot_fill_book_id_instrument_id_taker_order_id_fkey FOREIGN KEY (book_id, instrument_id, taker_order_id) REFERENCES economy.spot_order(book_id, instrument_id, order_id);


--
-- Name: spot_instrument spot_instrument_book_id_base_asset_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.spot_instrument
    ADD CONSTRAINT spot_instrument_book_id_base_asset_id_fkey FOREIGN KEY (book_id, base_asset_id) REFERENCES economy.asset(book_id, asset_id);


--
-- Name: spot_instrument spot_instrument_book_id_quote_asset_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.spot_instrument
    ADD CONSTRAINT spot_instrument_book_id_quote_asset_id_fkey FOREIGN KEY (book_id, quote_asset_id) REFERENCES economy.asset(book_id, asset_id);


--
-- Name: spot_match_step spot_match_step_book_id_instrument_id_order_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.spot_match_step
    ADD CONSTRAINT spot_match_step_book_id_instrument_id_order_id_fkey FOREIGN KEY (book_id, instrument_id, order_id) REFERENCES economy.spot_order(book_id, instrument_id, order_id);


--
-- Name: spot_order spot_order_book_id_instrument_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.spot_order
    ADD CONSTRAINT spot_order_book_id_instrument_id_fkey FOREIGN KEY (book_id, instrument_id) REFERENCES economy.spot_instrument(book_id, instrument_id);


--
-- Name: spot_price_level spot_price_level_book_id_instrument_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.spot_price_level
    ADD CONSTRAINT spot_price_level_book_id_instrument_id_fkey FOREIGN KEY (book_id, instrument_id) REFERENCES economy.spot_instrument(book_id, instrument_id);


--
-- Name: spot_settlement spot_settlement_book_id_base_asset_id_base_transaction_id_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.spot_settlement
    ADD CONSTRAINT spot_settlement_book_id_base_asset_id_base_transaction_id_fkey FOREIGN KEY (book_id, base_asset_id, base_transaction_id) REFERENCES economy.journal(book_id, asset_id, transaction_id);


--
-- Name: spot_settlement spot_settlement_book_id_quote_asset_id_quote_transaction_i_fkey; Type: FK CONSTRAINT; Schema: economy; Owner: -
--

ALTER TABLE ONLY economy.spot_settlement
    ADD CONSTRAINT spot_settlement_book_id_quote_asset_id_quote_transaction_i_fkey FOREIGN KEY (book_id, quote_asset_id, quote_transaction_id) REFERENCES economy.journal(book_id, asset_id, transaction_id);


--
-- PostgreSQL database dump complete
--


