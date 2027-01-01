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
-- Name: commerce; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA commerce;


--
-- Name: capture_erasure_roles(); Type: FUNCTION; Schema: commerce; Owner: -
--

CREATE FUNCTION commerce.capture_erasure_roles() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  home integer := 0;
  owners uuid[];
  creators jsonb;
  key_fields jsonb;
BEGIN
  -- The private support binding can be purged by any of its three parties.
  -- Its seller and beneficiary live on the buyer's home, possibly on another node.
  IF TG_OP = 'DELETE' THEN
    DELETE FROM commerce.erasure_role
    WHERE account_id IN (OLD.seller_account_id, OLD.beneficiary_account_id)
      AND source = 'prepaid_author_support' AND partition_no = (OLD.route >> 4)
      AND locator = jsonb_build_array(OLD.route, OLD.order_id);
    RETURN OLD;
  END IF;
  CASE TG_TABLE_NAME
    WHEN 'purchase_order' THEN
      home := NEW.route >> 4;
      owners := ARRAY[NEW.creator_account_id];
      key_fields := jsonb_build_array(NEW.route, NEW.order_id);
    WHEN 'prepaid_author_support' THEN
      home := NEW.route >> 4;
      owners := ARRAY[NEW.seller_account_id, NEW.beneficiary_account_id];
      key_fields := jsonb_build_array(NEW.route, NEW.order_id);
    WHEN 'work_subscription_renewal_state' THEN
      home := NEW.route >> 4;
      owners := ARRAY[NEW.buyer_account_id, NEW.creator_account_id];
      key_fields := jsonb_build_array(NEW.route, NEW.subscription_id);
    -- Development ledgers are admitted on home zero. Index their immutable
    -- captures, including co-creators who never submitted a command themselves.
    WHEN 'test_asset_command' THEN
      owners := ARRAY[NEW.actor_id];
      key_fields := jsonb_build_array(NEW.book_id, NEW.command_key);
    WHEN 'test_asset_order' THEN
      owners := ARRAY[NEW.buyer_id, NEW.seller_id];
      creators := NEW.capture->'creators';
      key_fields := jsonb_build_array(NEW.book_id, NEW.order_id);
    WHEN 'test_asset_submission' THEN
      IF cardinality(NEW.creators) NOT BETWEEN 1 AND 8 THEN
        RAISE EXCEPTION 'Invalid submission creators' USING ERRCODE = '23514';
      END IF;
      owners := array_append(NEW.creators, NEW.owner_id);
      key_fields := jsonb_build_array(NEW.book_id, NEW.submission_id);
    WHEN 'test_subscription' THEN
      owners := ARRAY[NEW.buyer_id];
      creators := NEW.terms->'creators';
      key_fields := jsonb_build_array(NEW.book_id, NEW.product, NEW.subscription_id);
    WHEN 'test_subscription_claim' THEN
      owners := ARRAY[NEW.buyer_id];
      key_fields := jsonb_build_array(NEW.book_id, NEW.product, NEW.target);
    WHEN 'test_book_command' THEN
      owners := ARRAY[NEW.account_id];
      key_fields := jsonb_build_array(NEW.book_id, NEW.operation);
    WHEN 'test_book_entry' THEN
      owners := ARRAY[NEW.reader_id];
      key_fields := jsonb_build_array(NEW.book_id, NEW.giveaway_id);
    ELSE
      RAISE EXCEPTION 'Unknown Commerce erasure source' USING ERRCODE = '23514';
  END CASE;
  IF TG_TABLE_NAME IN ('test_asset_order','test_subscription') THEN
    IF creators IS NULL OR jsonb_array_length(creators) NOT BETWEEN 1 AND 8 THEN
      RAISE EXCEPTION 'Invalid captured creators' USING ERRCODE = '23514';
    END IF;
    owners := owners || ARRAY(SELECT (c->>'accountId')::uuid FROM jsonb_array_elements(creators) c);
  END IF;
  INSERT INTO commerce.erasure_role(account_id, account_route, partition_no, source, locator)
  SELECT id, get_byte(uuid_send(id),10)*256 + get_byte(uuid_send(id),11), home, TG_TABLE_NAME, key_fields
  FROM (SELECT DISTINCT id FROM unnest(owners) id) subjects ORDER BY id
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;


--
-- Name: guard_captured_money(); Type: FUNCTION; Schema: commerce; Owner: -
--

CREATE FUNCTION commerce.guard_captured_money() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_TABLE_NAME = 'checkout_creation_attempt' THEN
    IF (NEW.money_unit, NEW.tax_behavior, NEW.api_version, NEW.request)
       IS DISTINCT FROM (OLD.money_unit, OLD.tax_behavior, OLD.api_version, OLD.request) THEN
      RAISE EXCEPTION 'Checkout creation money and request are immutable' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'purchase_order' THEN
    IF (NEW.money_unit, NEW.tax_behavior) IS DISTINCT FROM (OLD.money_unit, OLD.tax_behavior) THEN
      RAISE EXCEPTION 'Captured order money is immutable' USING ERRCODE = '23514';
    END IF;
  ELSE
    IF (NEW.money_unit, NEW.tax_behavior, NEW.unit_amount_minor)
       IS DISTINCT FROM (OLD.money_unit, OLD.tax_behavior, OLD.unit_amount_minor)
       AND (OLD.state <> 'active' OR NEW.revision <> OLD.revision + 1) THEN
      RAISE EXCEPTION 'Offer price and money adoption require an active new revision' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_content_edition(); Type: FUNCTION; Schema: commerce; Owner: -
--

CREATE FUNCTION commerce.guard_content_edition() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.content_edition IS DISTINCT FROM OLD.content_edition THEN
    RAISE EXCEPTION 'Captured Content edition is immutable, including unknown historical mapping' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_content_post(); Type: FUNCTION; Schema: commerce; Owner: -
--

CREATE FUNCTION commerce.guard_content_post() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.content_post IS DISTINCT FROM OLD.content_post THEN
    RAISE EXCEPTION 'Captured Content Post is immutable, including unknown historical mapping' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_creation_attempt(); Type: FUNCTION; Schema: commerce; Owner: -
--

CREATE FUNCTION commerce.guard_creation_attempt() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF (NEW.route, NEW.order_id, NEW.first_attempt_id, NEW.first_attempt_at, NEW.provider_key,
      NEW.success_url, NEW.cancel_url, NEW.expires_at, NEW.managed_payments)
     IS DISTINCT FROM
     (OLD.route, OLD.order_id, OLD.first_attempt_id, OLD.first_attempt_at, OLD.provider_key,
      OLD.success_url, OLD.cancel_url, OLD.expires_at, OLD.managed_payments)
     OR (OLD.retried AND NOT NEW.retried) THEN
    RAISE EXCEPTION 'Checkout creation intent is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_entitlement(); Type: FUNCTION; Schema: commerce; Owner: -
--

CREATE FUNCTION commerce.guard_entitlement() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF (NEW.route, NEW.entitlement_id, NEW.account_id, NEW.order_id, NEW.offer_id,
      NEW.target_subject_id, NEW.granted_at)
     IS DISTINCT FROM
     (OLD.route, OLD.entitlement_id, OLD.account_id, OLD.order_id, OLD.offer_id,
      OLD.target_subject_id, OLD.granted_at) THEN
    RAISE EXCEPTION 'Entitlement identity and benefit are immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_live_copy_sale(); Type: FUNCTION; Schema: commerce; Owner: -
--

CREATE FUNCTION commerce.guard_live_copy_sale() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM access.live_copy_gate g
   WHERE g.route=NEW.route AND g.applying_transaction=pg_current_xact_id() AND g.outcome='applying'
     AND g.module='commerce.creator-sale' AND NOT g.retired
     AND g.payload->>'creatorAccountId'=NEW.creator_account_id::text
     AND g.payload->'view'->>'orderId'=NEW.order_id::text
     AND g.payload->'view'->>'offerId'=NEW.offer_id::text
     AND g.payload->'view'->>'targetSubjectId'=NEW.target_subject_id::text
     AND g.payload->'view'->>'title'=NEW.title AND g.payload->'view'->>'currency'=NEW.currency
     AND (g.payload->'view'->>'unitAmountMinor')::bigint=NEW.unit_amount_minor
     AND NULLIF(g.payload->'view'->'moneyUnit','null'::jsonb) IS NOT DISTINCT FROM NEW.money_unit
     AND g.payload->'view'->>'taxBehavior' IS NOT DISTINCT FROM NEW.tax_behavior
     AND g.payload->'view'->>'settlement'=NEW.settlement
     AND (g.payload->'view'->>'createdAt')::timestamptz=NEW.created_at
     AND (g.payload->>'revision')::integer=NEW.source_revision
     AND g.payload->>'transactionId'=NEW.source_transaction_id::text
     AND (g.payload->>'epoch')::bigint=NEW.source_epoch
     AND (g.payload->>'position')::bigint=NEW.source_position
     AND (g.payload->>'eventSeq')::integer=NEW.source_event_seq
     AND g.payload->>'eventId'=NEW.source_event_id::text) THEN
  RAISE EXCEPTION 'Creator sale write requires native live receiving gate' USING ERRCODE='23514';
 END IF;
 IF TG_OP='UPDATE' AND (NEW.route,NEW.creator_account_id,NEW.order_id)
    IS DISTINCT FROM (OLD.route,OLD.creator_account_id,OLD.order_id) THEN
  RAISE EXCEPTION 'Creator sale identity is immutable' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END; $$;


--
-- Name: guard_offer_target(); Type: FUNCTION; Schema: commerce; Owner: -
--

CREATE FUNCTION commerce.guard_offer_target() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF (NEW.route, NEW.offer_id, NEW.creator_account_id, NEW.target_subject_id, NEW.title, NEW.currency, NEW.tax_code, NEW.royalty_basis_points)
     IS DISTINCT FROM
     (OLD.route, OLD.offer_id, OLD.creator_account_id, OLD.target_subject_id, OLD.title, OLD.currency, OLD.tax_code, OLD.royalty_basis_points) THEN
    RAISE EXCEPTION 'Offer target and non-price terms are immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_order(); Type: FUNCTION; Schema: commerce; Owner: -
--

CREATE FUNCTION commerce.guard_order() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  retention_copy_allowed boolean := false;
BEGIN
  IF (NEW.route, NEW.order_id, NEW.buyer_account_id, NEW.offer_id, NEW.offer_revision,
      NEW.creator_account_id, NEW.title, NEW.currency, NEW.unit_amount_minor, NEW.tax_code,
      NEW.royalty_basis_points, NEW.created_at, NEW.target_subject_id)
     IS DISTINCT FROM
     (OLD.route, OLD.order_id, OLD.buyer_account_id, OLD.offer_id, OLD.offer_revision,
      OLD.creator_account_id, OLD.title, OLD.currency, OLD.unit_amount_minor, OLD.tax_code,
      OLD.royalty_basis_points, OLD.created_at, OLD.target_subject_id) THEN
    RAISE EXCEPTION 'Order identity and captured offer terms are immutable' USING ERRCODE = '23514';
  END IF;
  IF OLD.checkout_session_id IS NOT NULL AND
     (NEW.checkout_session_id, NEW.checkout_url, NEW.checkout_expires_at)
     IS DISTINCT FROM (OLD.checkout_session_id, OLD.checkout_url, OLD.checkout_expires_at) THEN
    SELECT EXISTS (
      SELECT 1
      FROM access.account a
      JOIN access.erasure e ON (e.route,e.account_id)=(a.route,a.account_id)
      WHERE a.route=OLD.route AND a.account_id=OLD.buyer_account_id AND a.state='deleted'
        AND OLD.checkout_minimized_at IS NULL AND NEW.checkout_minimized_at IS NOT NULL
        AND e.at=NEW.checkout_minimized_at
        AND NEW.checkout_session_id=OLD.checkout_session_id
        AND OLD.checkout_url IS NOT NULL AND OLD.checkout_expires_at IS NOT NULL
        AND NEW.checkout_url IS NULL AND NEW.checkout_expires_at IS NULL
        AND EXISTS (SELECT 1 FROM commerce.purchase_order_retention_policy p
          WHERE (p.route,p.order_id,p.buyer_account_id)=(OLD.route,OLD.order_id,OLD.buyer_account_id))
        AND EXISTS (SELECT 1 FROM commerce.purchase_order_retained r
            WHERE (r.route,r.order_id,r.buyer_account_id)=(OLD.route,OLD.order_id,OLD.buyer_account_id)
              AND r.checkout_url=OLD.checkout_url)
    ) INTO retention_copy_allowed;
    IF NOT retention_copy_allowed THEN
      RAISE EXCEPTION 'Recorded checkout session is immutable' USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.checkout_minimized_at IS DISTINCT FROM OLD.checkout_minimized_at THEN
    RAISE EXCEPTION 'Checkout minimization requires the exact recorded Session' USING ERRCODE = '23514';
  END IF;
  IF OLD.checkout_minimized_at IS NOT NULL AND NEW.checkout_minimized_at IS DISTINCT FROM OLD.checkout_minimized_at THEN
    RAISE EXCEPTION 'Checkout minimization is immutable' USING ERRCODE = '23514';
  END IF;
  IF OLD.settlement = 'paid' AND NEW.settlement <> 'paid' THEN
    RAISE EXCEPTION 'Paid settlement cannot change' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_order_first_paid(); Type: FUNCTION; Schema: commerce; Owner: -
--

CREATE FUNCTION commerce.guard_order_first_paid() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.first_paid_at IS NOT NULL OR NEW.first_paid_transaction_id IS NOT NULL THEN
      RAISE EXCEPTION 'Initial order cannot supply a first paid receipt' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF (NEW.first_paid_at, NEW.first_paid_transaction_id)
     IS DISTINCT FROM (OLD.first_paid_at, OLD.first_paid_transaction_id)
     AND (
       OLD.first_paid_at IS NOT NULL OR OLD.settlement = 'paid' OR NEW.settlement <> 'paid'
       OR NEW.checkout_session_id IS NULL OR NEW.payment_intent_id IS NULL OR NEW.amount_tax_minor IS NULL
       OR NEW.first_paid_at IS DISTINCT FROM NEW.observed_at
       OR NEW.first_paid_transaction_id IS DISTINCT FROM NEW.transaction_id
     ) THEN
    RAISE EXCEPTION 'First paid receipt requires the original paid transition and is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_order_tax(); Type: FUNCTION; Schema: commerce; Owner: -
--

CREATE FUNCTION commerce.guard_order_tax() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF OLD.settlement = 'paid' AND NEW.amount_tax_minor IS DISTINCT FROM OLD.amount_tax_minor THEN
    RAISE EXCEPTION 'Paid Checkout tax evidence is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_payout_statement(); Type: FUNCTION; Schema: commerce; Owner: -
--

CREATE FUNCTION commerce.guard_payout_statement() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF OLD.state = 'paid' OR
   (NEW.route, NEW.statement_id, NEW.creator_account_id, NEW.period, NEW.currency)
   IS DISTINCT FROM (OLD.route, OLD.statement_id, OLD.creator_account_id, OLD.period, OLD.currency) THEN
   RAISE EXCEPTION 'Statement identity and paid statements are immutable' USING ERRCODE = '23514';
 END IF;
 IF NEW.money_unit IS DISTINCT FROM OLD.money_unit OR NEW.money_unit IS NULL THEN
   RAISE EXCEPTION 'Statement money interpretation unavailable' USING ERRCODE = '23514';
 END IF;
 IF NEW.state = 'paid' AND NEW.period >= to_char(NEW.paid_at AT TIME ZONE 'UTC', 'YYYY-MM') THEN
   RAISE EXCEPTION 'Only a completed UTC month can be paid' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END;
$$;


--
-- Name: guard_prepaid_author_support(); Type: FUNCTION; Schema: commerce; Owner: -
--

CREATE FUNCTION commerce.guard_prepaid_author_support() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'Captured prepaid author support terms are immutable' USING ERRCODE = '23514';
END;
$$;


--
-- Name: guard_transaction(); Type: FUNCTION; Schema: commerce; Owner: -
--

CREATE FUNCTION commerce.guard_transaction() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'Recorded Stripe transactions are immutable' USING ERRCODE = '23514';
END;
$$;


--
-- Name: guard_work_buyout(); Type: FUNCTION; Schema: commerce; Owner: -
--

CREATE FUNCTION commerce.guard_work_buyout() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.work_buyout IS DISTINCT FROM OLD.work_buyout THEN
    RAISE EXCEPTION 'Captured Work buyout is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_work_credit_funded(); Type: FUNCTION; Schema: commerce; Owner: -
--

CREATE FUNCTION commerce.guard_work_credit_funded() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.work_credit_funded_binding IS NOT NULL THEN
      RAISE EXCEPTION 'Initial order cannot supply a credit-funded Work receipt' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.work_credit_funded_binding IS DISTINCT FROM OLD.work_credit_funded_binding
     AND (
       OLD.work_credit_funded_binding IS NOT NULL OR OLD.settlement <> 'pending' OR OLD.revision <> 1
       OR NEW.revision <> 2 OR NEW.transaction_id IS DISTINCT FROM OLD.transaction_id
     ) THEN
    RAISE EXCEPTION 'Credit-funded Work receipt requires original order creation and is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_work_programme_assignment(); Type: FUNCTION; Schema: commerce; Owner: -
--

CREATE FUNCTION commerce.guard_work_programme_assignment() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Work programme assignment retains its revocation lineage' USING ERRCODE = '23514';
  ELSIF TG_OP = 'INSERT' THEN
    IF NEW.revision <> 1 OR NEW.state <> 'eligible' THEN
      RAISE EXCEPTION 'Invalid initial Work programme assignment' USING ERRCODE = '23514';
    END IF;
  ELSIF (NEW.route, NEW.work_id, NEW.programme_id, NEW.assignment_id, NEW.catalogue_id,
         NEW.publication_revision_id, NEW.occurrence_id, NEW.body_language,
         NEW.target_post_id, NEW.target_revision_id, NEW.target_sha256)
        IS DISTINCT FROM
        (OLD.route, OLD.work_id, OLD.programme_id, OLD.assignment_id, OLD.catalogue_id,
         OLD.publication_revision_id, OLD.occurrence_id, OLD.body_language,
         OLD.target_post_id, OLD.target_revision_id, OLD.target_sha256)
        OR NEW.state = OLD.state OR NEW.revision <> OLD.revision + 1 THEN
    RAISE EXCEPTION 'Work programme assignment requires an exact next lifecycle revision' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_work_programme_publisher_authority(); Type: FUNCTION; Schema: commerce; Owner: -
--

CREATE FUNCTION commerce.guard_work_programme_publisher_authority() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Work programme publisher authority retains its revocation lineage' USING ERRCODE = '23514';
  ELSIF TG_OP = 'INSERT' THEN
    IF NEW.revision <> 1 OR NEW.state <> 'authorized' THEN
      RAISE EXCEPTION 'Invalid initial Work programme publisher authority' USING ERRCODE = '23514';
    END IF;
  ELSIF (NEW.route, NEW.work_id, NEW.programme_id, NEW.authority_id, NEW.catalogue_id,
         NEW.publication_revision_id, NEW.occurrence_id, NEW.body_language,
         NEW.target_post_id, NEW.target_revision_id, NEW.target_sha256)
        IS DISTINCT FROM
        (OLD.route, OLD.work_id, OLD.programme_id, OLD.authority_id, OLD.catalogue_id,
         OLD.publication_revision_id, OLD.occurrence_id, OLD.body_language,
         OLD.target_post_id, OLD.target_revision_id, OLD.target_sha256)
        OR NEW.state = OLD.state OR NEW.revision <> OLD.revision + 1 THEN
    RAISE EXCEPTION 'Work programme publisher authority requires an exact next lifecycle revision' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_work_subscription_renewal_attempt(); Type: FUNCTION; Schema: commerce; Owner: -
--

CREATE FUNCTION commerce.guard_work_subscription_renewal_attempt() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF (NEW.route, NEW.subscription_id, NEW.starts_at, NEW.ends_at, NEW.provider_key,
      NEW.transaction_id, NEW.previous_payment_transaction_id)
     IS DISTINCT FROM
     (OLD.route, OLD.subscription_id, OLD.starts_at, OLD.ends_at, OLD.provider_key,
      OLD.transaction_id, OLD.previous_payment_transaction_id) THEN
    RAISE EXCEPTION 'Work subscription renewal attempt is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_work_subscription_renewal_state(); Type: FUNCTION; Schema: commerce; Owner: -
--

CREATE FUNCTION commerce.guard_work_subscription_renewal_state() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF (NEW.route, NEW.subscription_id, NEW.buyer_account_id, NEW.creator_account_id,
      NEW.terms, NEW.consent_transaction_id)
     IS DISTINCT FROM
     (OLD.route, OLD.subscription_id, OLD.buyer_account_id, OLD.creator_account_id,
      OLD.terms, OLD.consent_transaction_id)
     OR (OLD.cancelled_transaction_id IS NOT NULL
         AND (NEW.cancelled_transaction_id, NEW.cancelled_at)
             IS DISTINCT FROM (OLD.cancelled_transaction_id, OLD.cancelled_at)) THEN
    RAISE EXCEPTION 'Work subscription terms, consent and cancellation are immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: live_copy_intent_commit(); Type: FUNCTION; Schema: commerce; Owner: -
--

CREATE FUNCTION commerce.live_copy_intent_commit() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE buyer uuid; creator uuid; intent_key jsonb; intent_kind text; buyer_state text; fenced boolean;
BEGIN
 IF NEW.order_id IS NULL THEN RETURN NULL; END IF;
 SELECT o.buyer_account_id,o.creator_account_id,a.state,a.authn_fenced INTO buyer,creator,buyer_state,fenced
   FROM commerce.purchase_order o JOIN access.account a ON (a.route,a.account_id)=(o.route,o.buyer_account_id)
   WHERE o.route=NEW.route AND o.order_id=NEW.order_id FOR UPDATE OF a FOR SHARE OF o;
 IF NOT FOUND THEN RAISE EXCEPTION 'Commerce intent requires native business roles' USING ERRCODE='23514'; END IF;
 IF buyer_state<>'active' OR fenced THEN
  RAISE EXCEPTION 'Commerce intent requires active native source account' USING ERRCODE='23514';
 END IF;
 IF TG_TABLE_NAME='creator_sale_work' THEN
  intent_kind:='commerce-work'; intent_key:=jsonb_build_object('orderId',NEW.order_id);
 ELSE
  intent_kind:='commerce-receipt'; intent_key:=jsonb_build_object('partition',NEW.partition_no,'position',NEW.position::text,'eventSeq',NEW.event_seq);
 END IF;
 IF NOT EXISTS(SELECT 1 FROM access.live_copy_business_inventory i WHERE i.route=NEW.route AND i.account_id=buyer AND i.kind=intent_kind AND i.locator=intent_key)
   OR NOT EXISTS(SELECT 1 FROM access.live_copy_business_inventory i WHERE i.route=NEW.route AND i.account_id=creator AND i.kind=intent_kind AND i.locator=intent_key) THEN
  RAISE EXCEPTION 'Commerce intent requires committed native role inventory' USING ERRCODE='23514';
 END IF;
 RETURN NULL;
END; $$;


--
-- Name: preserve_erasure_role(); Type: FUNCTION; Schema: commerce; Owner: -
--

CREATE FUNCTION commerce.preserve_erasure_role() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'DELETE' AND OLD.source = 'prepaid_author_support' AND NOT EXISTS (
    SELECT FROM commerce.prepaid_author_support
    WHERE route = (OLD.locator->>0)::integer AND order_id = (OLD.locator->>1)::uuid
  ) THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'Commerce role has no committed disposition' USING ERRCODE = '23514';
END;
$$;


--
-- Name: preserve_live_copy_intent(); Type: FUNCTION; Schema: commerce; Owner: -
--

CREATE FUNCTION commerce.preserve_live_copy_intent() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_TABLE_NAME='creator_sale_work' THEN
  IF (NEW.route,NEW.order_id)=(OLD.route,OLD.order_id) THEN RETURN NEW; END IF;
 ELSE
  IF (NEW.partition_no,NEW.position,NEW.event_seq,NEW.epoch,NEW.event_id,NEW.route)
     =(OLD.partition_no,OLD.position,OLD.event_seq,OLD.epoch,OLD.event_id,OLD.route)
    AND ((NEW.order_id,NEW.source_revision,NEW.state) IS NOT DISTINCT FROM (OLD.order_id,OLD.source_revision,OLD.state)
      OR (NEW.order_id IS NULL AND NEW.source_revision IS NULL AND NEW.state='minimized')) THEN RETURN NEW; END IF;
 END IF;
 RAISE EXCEPTION 'Commerce live copy intent identity is immutable' USING ERRCODE='23514';
END; $$;


--
-- Name: require_work_programme_publisher_authority(); Type: FUNCTION; Schema: commerce; Owner: -
--

CREATE FUNCTION commerce.require_work_programme_publisher_authority() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.publisher_authority_id IS DISTINCT FROM OLD.publisher_authority_id
       OR (NEW.state = 'revoked' AND NEW.publisher_authority_revision IS DISTINCT FROM OLD.publisher_authority_revision) THEN
      RAISE EXCEPTION 'Work programme assignment retains its exact publisher authority' USING ERRCODE = '23514';
    END IF;
  END IF;
  -- Revoking the assignment must remain possible after the publisher authority is already revoked.
  IF NEW.state = 'eligible' THEN
    -- Only co-routed Work-home rows are locked. A revocation cannot slip between the point
    -- observation and commit; unrelated Content/account owners are never locked here.
    PERFORM 1
    FROM commerce.work_programme_publisher_authority AS authority
    WHERE authority.route = NEW.route AND authority.authority_id = NEW.publisher_authority_id
      AND authority.revision = NEW.publisher_authority_revision AND authority.state = 'authorized'
    FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Work programme assignment requires current exact publisher authority' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: valid_content_edition(jsonb); Type: FUNCTION; Schema: commerce; Owner: -
--

CREATE FUNCTION commerce.valid_content_edition(value jsonb) RETURNS boolean
    LANGUAGE plpgsql IMMUTABLE STRICT
    AS $_$
DECLARE
  benefit jsonb := value->'benefit';
  resource jsonb := benefit->'resource';
  version jsonb := benefit->'version';
  source jsonb := value->'source';
  native_id uuid;
BEGIN
  IF octet_length(value::text) > 4096 THEN RETURN false; END IF;
  IF NOT COALESCE(
    jsonb_typeof(value) = 'object' AND
    value - ARRAY['benefit','creatorAccountId','targetSubjectId','source','saleTermsReference','delivery','acquisition','quantity'] = '{}'::jsonb AND
    jsonb_typeof(benefit) = 'object' AND
    benefit - ARRAY['kind','resourceType','resource','version','action'] = '{}'::jsonb AND
    benefit->>'kind' = 'content-edition' AND benefit->>'resourceType' = 'content.edition' AND benefit->>'action' = 'edition:read' AND
    jsonb_typeof(resource) = 'object' AND resource - ARRAY['route','id'] = '{}'::jsonb AND
    jsonb_typeof(resource->'route') = 'number' AND resource->>'id' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' AND
    jsonb_typeof(version) = 'object' AND version - ARRAY['revisionId','sha256'] = '{}'::jsonb AND
    version->>'revisionId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' AND version->>'sha256' ~ '^[a-f0-9]{64}$' AND
    value->>'creatorAccountId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' AND value->>'targetSubjectId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' AND
    jsonb_typeof(source) = 'object' AND source - ARRAY['threadId','postId','licence'] = '{}'::jsonb AND
    source->>'threadId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' AND source->>'postId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' AND
    jsonb_typeof(source->'licence') = 'string' AND char_length(source->>'licence') BETWEEN 1 AND 256 AND
    jsonb_typeof(value->'saleTermsReference') = 'string' AND char_length(value->>'saleTermsReference') BETWEEN 1 AND 256 AND
    value->>'delivery' = 'fixed-content-edition' AND value->>'acquisition' = 'one-time-account-bound' AND
    value->'quantity' = '1'::jsonb,
    false) THEN RETURN false; END IF;
  native_id := (resource->>'id')::uuid;
  RETURN (resource->>'route')::integer = get_byte(uuid_send(native_id), 10) * 256 + get_byte(uuid_send(native_id), 11)
     AND (resource->>'route')::numeric = (resource->>'route')::integer;
EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN
  RETURN false;
END;
$_$;


--
-- Name: valid_content_post(jsonb); Type: FUNCTION; Schema: commerce; Owner: -
--

CREATE FUNCTION commerce.valid_content_post(value jsonb) RETURNS boolean
    LANGUAGE plpgsql IMMUTABLE STRICT
    AS $_$
DECLARE benefit jsonb; resource jsonb; native_id uuid; native_route integer;
BEGIN
  IF octet_length(value::text) > 4096 OR jsonb_typeof(value) <> 'object'
     OR NOT value ?& ARRAY['benefit','creatorAccountId','targetSubjectId','saleTermsReference','delivery','acquisition','quantity']
     OR value - ARRAY['benefit','creatorAccountId','targetSubjectId','saleTermsReference','delivery','acquisition','quantity'] <> '{}'::jsonb
     OR value->>'saleTermsReference' IS DISTINCT FROM 'content-post-revisions-v1'
     OR value->>'delivery' IS DISTINCT FROM 'eligible-post-revisions'
     OR value->>'acquisition' IS DISTINCT FROM 'one-time-account-bound'
     OR value->'quantity' IS DISTINCT FROM '1'::jsonb THEN RETURN false; END IF;
  benefit := value->'benefit';
  IF jsonb_typeof(benefit) <> 'object'
     OR NOT benefit ?& ARRAY['kind','resourceType','resource','action']
     OR benefit - ARRAY['kind','resourceType','resource','action'] <> '{}'::jsonb
     OR benefit->>'kind' IS DISTINCT FROM 'content-post'
     OR benefit->>'resourceType' IS DISTINCT FROM 'content.post'
     OR benefit->>'action' IS DISTINCT FROM 'post:read' THEN RETURN false; END IF;
  resource := benefit->'resource';
  IF jsonb_typeof(resource) <> 'object'
     OR NOT resource ?& ARRAY['route','id']
     OR resource - ARRAY['route','id'] <> '{}'::jsonb
     OR jsonb_typeof(resource->'route') IS DISTINCT FROM 'number'
     OR jsonb_typeof(resource->'id') IS DISTINCT FROM 'string'
     OR jsonb_typeof(value->'creatorAccountId') IS DISTINCT FROM 'string'
     OR jsonb_typeof(value->'targetSubjectId') IS DISTINCT FROM 'string'
     OR resource->>'id' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
     OR value->>'creatorAccountId' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
     OR value->>'targetSubjectId' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' THEN
    RETURN false;
  END IF;
  native_id := (resource->>'id')::uuid;
  native_route := get_byte(uuid_send(native_id), 10) * 256 + get_byte(uuid_send(native_id), 11);
  RETURN (resource->>'route')::integer = native_route
     AND (resource->>'route')::numeric = native_route;
EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN
  RETURN false;
END;
$_$;


--
-- Name: valid_money_unit(jsonb); Type: FUNCTION; Schema: commerce; Owner: -
--

CREATE FUNCTION commerce.valid_money_unit(value jsonb) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT value IN (
    '{"system":"stripe-api","exponent":0,"factsVersion":"stripe-money-v1"}'::jsonb,
    '{"system":"stripe-api","exponent":2,"factsVersion":"stripe-money-v1"}'::jsonb
  );
$$;


--
-- Name: valid_work_buyout(jsonb); Type: FUNCTION; Schema: commerce; Owner: -
--

CREATE FUNCTION commerce.valid_work_buyout(value jsonb) RETURNS boolean
    LANGUAGE plpgsql IMMUTABLE STRICT
    AS $_$
DECLARE work_id uuid; programme_id uuid;
BEGIN
  IF octet_length(value::text) > 1024 OR jsonb_typeof(value) <> 'object'
     OR NOT value ?& ARRAY['kind','workId','programmeId','phase','delivery']
     OR value - ARRAY['kind','workId','programmeId','phase','delivery'] <> '{}'::jsonb
     OR value->>'kind' IS DISTINCT FROM 'work-buyout-v1'
     OR COALESCE(value->>'phase', '') NOT IN ('complete','early-access')
     OR value->>'delivery' IS DISTINCT FROM 'current-and-future-eligible-releases'
     OR jsonb_typeof(value->'workId') IS DISTINCT FROM 'string'
     OR jsonb_typeof(value->'programmeId') IS DISTINCT FROM 'string'
     OR value->>'workId' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
     OR value->>'programmeId' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  THEN RETURN false; END IF;
  work_id := (value->>'workId')::uuid;
  programme_id := (value->>'programmeId')::uuid;
  RETURN get_byte(uuid_send(work_id), 10) = get_byte(uuid_send(programme_id), 10)
     AND get_byte(uuid_send(work_id), 11) = get_byte(uuid_send(programme_id), 11);
END;
$_$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: benefit_acquisition; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.benefit_acquisition (
    route integer NOT NULL,
    buyer_account_id uuid NOT NULL,
    benefit jsonb NOT NULL,
    slot_id uuid NOT NULL,
    order_id uuid NOT NULL,
    CONSTRAINT benefit_acquisition_benefit_check CHECK ((octet_length((benefit)::text) <= 1024)),
    CONSTRAINT benefit_acquisition_check CHECK ((route = ((get_byte(uuid_send(buyer_account_id), 10) * 256) + get_byte(uuid_send(buyer_account_id), 11)))),
    CONSTRAINT benefit_acquisition_check1 CHECK ((route = ((get_byte(uuid_send(slot_id), 10) * 256) + get_byte(uuid_send(slot_id), 11)))),
    CONSTRAINT benefit_acquisition_check2 CHECK ((route = ((get_byte(uuid_send(order_id), 10) * 256) + get_byte(uuid_send(order_id), 11)))),
    CONSTRAINT benefit_acquisition_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: buyer_payment_method; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.buyer_payment_method (
    route integer NOT NULL,
    buyer_account_id uuid NOT NULL,
    provider_namespace text NOT NULL,
    livemode boolean NOT NULL,
    profile_revision uuid NOT NULL,
    method_id uuid NOT NULL,
    setup_id uuid NOT NULL,
    payment_method_id text,
    state text NOT NULL,
    CONSTRAINT buyer_payment_method_home CHECK ((SUBSTRING(uuid_send(method_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(buyer_account_id) FROM 11 FOR 2))),
    CONSTRAINT buyer_payment_method_payment_method_id_check CHECK ((payment_method_id ~ '^pm_[A-Za-z0-9]{1,120}$'::text)),
    CONSTRAINT buyer_payment_method_provider_state CHECK (((payment_method_id IS NULL) = (state = 'removed'::text))),
    CONSTRAINT buyer_payment_method_state_check CHECK ((state = ANY (ARRAY['ready'::text, 'removing'::text, 'removed'::text])))
);


--
-- Name: buyer_payment_profile; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.buyer_payment_profile (
    route integer NOT NULL,
    buyer_account_id uuid NOT NULL,
    provider_namespace text NOT NULL,
    livemode boolean NOT NULL,
    profile_revision uuid NOT NULL,
    first_attempt_at timestamp with time zone,
    customer_id text,
    provider_erased boolean DEFAULT false NOT NULL,
    CONSTRAINT buyer_payment_profile_customer_id_check CHECK ((customer_id ~ '^cus_[A-Za-z0-9]{1,120}$'::text)),
    CONSTRAINT buyer_payment_profile_home CHECK (((route = ((get_byte(uuid_send(buyer_account_id), 10) * 256) + get_byte(uuid_send(buyer_account_id), 11))) AND (SUBSTRING(uuid_send(profile_revision) FROM 11 FOR 2) = SUBSTRING(uuid_send(buyer_account_id) FROM 11 FOR 2)))),
    CONSTRAINT buyer_payment_profile_livemode_check CHECK ((livemode = false)),
    CONSTRAINT buyer_payment_profile_provider_attempt CHECK (((customer_id IS NULL) OR (first_attempt_at IS NOT NULL))),
    CONSTRAINT buyer_payment_profile_provider_namespace_check CHECK ((provider_namespace ~ '^[A-Za-z0-9_-]{1,64}$'::text))
);


--
-- Name: buyer_payment_setup; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.buyer_payment_setup (
    route integer NOT NULL,
    buyer_account_id uuid NOT NULL,
    provider_namespace text NOT NULL,
    livemode boolean NOT NULL,
    profile_revision uuid NOT NULL,
    setup_id uuid NOT NULL,
    request_key_hash text NOT NULL,
    consented_at timestamp with time zone NOT NULL,
    consent_terms text NOT NULL,
    first_attempt_at timestamp with time zone,
    setup_intent_id text,
    state text NOT NULL,
    CONSTRAINT buyer_payment_setup_consent_terms_check CHECK ((consent_terms = 'on-session-reuse-v1'::text)),
    CONSTRAINT buyer_payment_setup_home CHECK ((SUBSTRING(uuid_send(setup_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(buyer_account_id) FROM 11 FOR 2))),
    CONSTRAINT buyer_payment_setup_provider_attempt CHECK (((setup_intent_id IS NULL) OR ((state = 'pending'::text) AND (first_attempt_at IS NOT NULL)))),
    CONSTRAINT buyer_payment_setup_request_key_hash_check CHECK ((request_key_hash ~ '^[a-f0-9]{64}$'::text)),
    CONSTRAINT buyer_payment_setup_setup_intent_id_check CHECK ((setup_intent_id ~ '^seti_[A-Za-z0-9]{1,120}$'::text)),
    CONSTRAINT buyer_payment_setup_state_check CHECK ((state = ANY (ARRAY['pending'::text, 'succeeded'::text, 'canceled'::text])))
);


--
-- Name: checkout_creation_attempt; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.checkout_creation_attempt (
    route integer NOT NULL,
    order_id uuid NOT NULL,
    first_attempt_id uuid NOT NULL,
    first_attempt_at timestamp with time zone NOT NULL,
    provider_key text NOT NULL,
    success_url text NOT NULL,
    cancel_url text NOT NULL,
    expires_at bigint NOT NULL,
    managed_payments boolean NOT NULL,
    retried boolean DEFAULT false NOT NULL,
    money_unit jsonb,
    tax_behavior text,
    api_version text,
    request jsonb,
    CONSTRAINT checkout_creation_attempt_api_version_check CHECK (((api_version IS NULL) OR (api_version = ANY (ARRAY['2026-09-30.endive'::text, '2026-10-28.endive'::text, '2026-12-16.endive'::text])))),
    CONSTRAINT checkout_creation_attempt_cancel_check CHECK (((octet_length(cancel_url) >= 1) AND (octet_length(cancel_url) <= 8192))),
    CONSTRAINT checkout_creation_attempt_expiry_check CHECK ((expires_at > 0)),
    CONSTRAINT checkout_creation_attempt_home_check CHECK ((route = ((get_byte(uuid_send(order_id), 10) * 256) + get_byte(uuid_send(order_id), 11)))),
    CONSTRAINT checkout_creation_attempt_key_check CHECK ((provider_key = ('order:'::text || (order_id)::text))),
    CONSTRAINT checkout_creation_attempt_money_unit_check CHECK (((money_unit IS NULL) OR commerce.valid_money_unit(money_unit))),
    CONSTRAINT checkout_creation_attempt_request_check CHECK (((request IS NULL) OR ((jsonb_typeof(request) = 'object'::text) AND (octet_length((request)::text) <= 32768)))),
    CONSTRAINT checkout_creation_attempt_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT checkout_creation_attempt_success_check CHECK (((octet_length(success_url) >= 1) AND (octet_length(success_url) <= 8192))),
    CONSTRAINT checkout_creation_attempt_tax_behavior_check CHECK (((tax_behavior IS NULL) OR (tax_behavior = 'exclusive'::text)))
);


--
-- Name: checkout_work; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.checkout_work (
    trigger_key text NOT NULL,
    kind text NOT NULL,
    ordinal bigint NOT NULL,
    intent text,
    order_id uuid,
    route integer GENERATED ALWAYS AS (((get_byte(uuid_send(order_id), 10) * 256) + get_byte(uuid_send(order_id), 11))) STORED,
    payload jsonb,
    session_lane text,
    next_run timestamp with time zone,
    lease_id uuid,
    attempt integer DEFAULT 0 NOT NULL,
    finished_at timestamp with time zone,
    failure text,
    CONSTRAINT checkout_work_attempt_check CHECK ((attempt >= 0)),
    CONSTRAINT checkout_work_check CHECK (((lease_id IS NULL) OR (next_run IS NOT NULL))),
    CONSTRAINT checkout_work_check1 CHECK ((((finished_at IS NULL) AND (intent IS NOT NULL) AND (failure IS NULL) AND ((order_id IS NOT NULL) OR ((kind = 'event'::text) AND (payload IS NOT NULL))) AND ((next_run IS NOT NULL) OR (session_lane IS NOT NULL))) OR ((finished_at IS NOT NULL) AND (intent IS NULL) AND (order_id IS NULL) AND (payload IS NULL) AND (session_lane IS NULL) AND (next_run IS NULL)))),
    CONSTRAINT checkout_work_check2 CHECK (((session_lane IS NULL) OR ((kind <> 'royalty'::text) AND (order_id IS NOT NULL) AND (payload IS NULL)))),
    CONSTRAINT checkout_work_failure_check CHECK ((failure = ANY (ARRAY['mismatch'::text, 'unavailable'::text, 'command'::text]))),
    CONSTRAINT checkout_work_kind_check CHECK ((kind = ANY (ARRAY['event'::text, 'repair'::text, 'reconcile'::text, 'expiry'::text, 'royalty'::text]))),
    CONSTRAINT checkout_work_session_lane_check CHECK ((session_lane ~ '^[a-f0-9]{64}$'::text)),
    CONSTRAINT checkout_work_trigger_key_check CHECK ((trigger_key ~ '^[a-f0-9]{64}$'::text))
);


--
-- Name: checkout_work_ordinal_seq; Type: SEQUENCE; Schema: commerce; Owner: -
--

ALTER TABLE commerce.checkout_work ALTER COLUMN ordinal ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME commerce.checkout_work_ordinal_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: creator_sale; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.creator_sale (
    route integer NOT NULL,
    creator_account_id uuid NOT NULL,
    order_id uuid NOT NULL,
    offer_id uuid NOT NULL,
    target_subject_id uuid NOT NULL,
    title text NOT NULL,
    currency text NOT NULL,
    unit_amount_minor bigint NOT NULL,
    money_unit jsonb,
    tax_behavior text,
    settlement text NOT NULL,
    created_at timestamp with time zone NOT NULL,
    source_revision integer NOT NULL,
    source_transaction_id uuid NOT NULL,
    source_epoch bigint NOT NULL,
    source_position bigint NOT NULL,
    source_event_seq integer NOT NULL,
    source_event_id uuid NOT NULL,
    CONSTRAINT creator_sale_check CHECK ((route = ((get_byte(uuid_send(creator_account_id), 10) * 256) + get_byte(uuid_send(creator_account_id), 11)))),
    CONSTRAINT creator_sale_currency_check CHECK ((currency ~ '^[a-z]{3}$'::text)),
    CONSTRAINT creator_sale_money_unit_check CHECK (((money_unit IS NULL) OR (money_unit = ANY (ARRAY['{"system": "stripe-api", "exponent": 0, "factsVersion": "stripe-money-v1"}'::jsonb, '{"system": "stripe-api", "exponent": 2, "factsVersion": "stripe-money-v1"}'::jsonb])))),
    CONSTRAINT creator_sale_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT creator_sale_settlement_check CHECK ((settlement = ANY (ARRAY['pending'::text, 'paid'::text, 'failed'::text, 'unknown'::text]))),
    CONSTRAINT creator_sale_source_epoch_check CHECK ((source_epoch >= 1)),
    CONSTRAINT creator_sale_source_event_seq_check CHECK (((source_event_seq >= 0) AND (source_event_seq <= 999))),
    CONSTRAINT creator_sale_source_position_check CHECK ((source_position >= 1)),
    CONSTRAINT creator_sale_source_revision_check CHECK ((source_revision >= 1)),
    CONSTRAINT creator_sale_tax_behavior_check CHECK ((tax_behavior = 'exclusive'::text)),
    CONSTRAINT creator_sale_title_check CHECK (((char_length(title) <= 512) AND (octet_length(title) <= 2048))),
    CONSTRAINT creator_sale_unit_amount_minor_check CHECK (((unit_amount_minor >= 1) AND (unit_amount_minor <= 99999999)))
);


--
-- Name: creator_sale_admission_recovery; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.creator_sale_admission_recovery (
    partition_no integer NOT NULL,
    "position" bigint NOT NULL,
    event_seq integer NOT NULL,
    epoch bigint NOT NULL,
    event_id uuid NOT NULL,
    event_type text NOT NULL,
    retry_at timestamp with time zone DEFAULT (now() + '00:10:00'::interval) NOT NULL,
    CONSTRAINT creator_sale_admission_recovery_epoch_check CHECK ((epoch >= 1)),
    CONSTRAINT creator_sale_admission_recovery_event_seq_check CHECK (((event_seq >= 0) AND (event_seq <= 999))),
    CONSTRAINT creator_sale_admission_recovery_event_type_check CHECK ((event_type = ANY (ARRAY['com.rezics.commerce.order.created.v1'::text, 'com.rezics.commerce.order.updated.v1'::text]))),
    CONSTRAINT creator_sale_admission_recovery_partition_no_check CHECK (((partition_no >= 0) AND (partition_no <= 4095))),
    CONSTRAINT creator_sale_admission_recovery_position_check CHECK (("position" >= 1))
);


--
-- Name: creator_sale_receipt; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.creator_sale_receipt (
    partition_no integer NOT NULL,
    "position" bigint NOT NULL,
    event_seq integer NOT NULL,
    epoch bigint NOT NULL,
    event_id uuid NOT NULL,
    route integer NOT NULL,
    order_id uuid,
    source_revision integer,
    state text DEFAULT 'pending'::text NOT NULL,
    CONSTRAINT creator_sale_receipt_check CHECK ((partition_no = (route >> 4))),
    CONSTRAINT creator_sale_receipt_check1 CHECK ((route = ((get_byte(uuid_send(order_id), 10) * 256) + get_byte(uuid_send(order_id), 11)))),
    CONSTRAINT creator_sale_receipt_epoch_check CHECK ((epoch >= 1)),
    CONSTRAINT creator_sale_receipt_event_seq_check CHECK (((event_seq >= 0) AND (event_seq <= 999))),
    CONSTRAINT creator_sale_receipt_partition_no_check CHECK (((partition_no >= 0) AND (partition_no <= 4095))),
    CONSTRAINT creator_sale_receipt_position_check CHECK (("position" >= 1)),
    CONSTRAINT creator_sale_receipt_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT creator_sale_receipt_source_revision_check CHECK ((source_revision >= 1)),
    CONSTRAINT creator_sale_receipt_state_check CHECK ((state = ANY (ARRAY['pending'::text, 'minimized'::text])))
);


--
-- Name: creator_sale_work; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.creator_sale_work (
    route integer NOT NULL,
    order_id uuid NOT NULL,
    generation bigint DEFAULT 1 NOT NULL,
    observed_revision integer,
    observed_transaction_id uuid,
    state text DEFAULT 'pending'::text NOT NULL,
    gap text,
    next_run timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT creator_sale_work_check CHECK ((route = ((get_byte(uuid_send(order_id), 10) * 256) + get_byte(uuid_send(order_id), 11)))),
    CONSTRAINT creator_sale_work_generation_check CHECK ((generation >= 1)),
    CONSTRAINT creator_sale_work_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT creator_sale_work_state_check CHECK ((state = ANY (ARRAY['pending'::text, 'verified'::text])))
);


--
-- Name: creator_sales_frontier; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.creator_sales_frontier (
    partition_no integer NOT NULL,
    epoch bigint NOT NULL,
    after_route integer NOT NULL,
    after_order uuid DEFAULT '00000000-0000-0000-0000-000000000000'::uuid NOT NULL,
    phase text DEFAULT 'scanning'::text NOT NULL,
    next_run timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT creator_sales_frontier_check CHECK (((after_route >= (partition_no * 16)) AND (after_route <= ((partition_no * 16) + 15)))),
    CONSTRAINT creator_sales_frontier_epoch_check CHECK ((epoch >= 1)),
    CONSTRAINT creator_sales_frontier_partition_no_check CHECK (((partition_no >= 0) AND (partition_no <= 4095))),
    CONSTRAINT creator_sales_frontier_phase_check CHECK ((phase = ANY (ARRAY['scanning'::text, 'covered'::text])))
);


--
-- Name: creator_sales_sweep; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.creator_sales_sweep (
    partition_no integer NOT NULL,
    next_run timestamp with time zone NOT NULL,
    lease_id uuid,
    attempt integer DEFAULT 0 NOT NULL,
    CONSTRAINT creator_sales_sweep_attempt_check CHECK ((attempt >= 0)),
    CONSTRAINT creator_sales_sweep_partition_no_check CHECK (((partition_no >= 0) AND (partition_no <= 4095)))
);


--
-- Name: entitlement; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.entitlement (
    route integer NOT NULL,
    entitlement_id uuid NOT NULL,
    account_id uuid NOT NULL,
    order_id uuid NOT NULL,
    offer_id uuid NOT NULL,
    target_subject_id uuid NOT NULL,
    granted_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone,
    revoke_reason text,
    revision integer NOT NULL,
    transaction_id uuid NOT NULL,
    content_edition jsonb,
    content_post jsonb,
    work_buyout jsonb,
    CONSTRAINT entitlement_check CHECK ((route = ((get_byte(uuid_send(entitlement_id), 10) * 256) + get_byte(uuid_send(entitlement_id), 11)))),
    CONSTRAINT entitlement_check1 CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT entitlement_check2 CHECK ((route = ((get_byte(uuid_send(order_id), 10) * 256) + get_byte(uuid_send(order_id), 11)))),
    CONSTRAINT entitlement_check3 CHECK (((revoked_at IS NULL) = (revoke_reason IS NULL))),
    CONSTRAINT entitlement_content_edition_check CHECK (((content_edition IS NULL) OR commerce.valid_content_edition(content_edition))),
    CONSTRAINT entitlement_content_post_check CHECK (((content_post IS NULL) OR commerce.valid_content_post(content_post))),
    CONSTRAINT entitlement_edition_subject CHECK (((content_edition IS NULL) OR ((content_edition ->> 'targetSubjectId'::text) = (target_subject_id)::text))),
    CONSTRAINT entitlement_native_benefit_exclusive CHECK (((content_post IS NULL) OR (content_edition IS NULL))),
    CONSTRAINT entitlement_post_subject CHECK (((content_post IS NULL) OR ((content_post ->> 'targetSubjectId'::text) = (target_subject_id)::text))),
    CONSTRAINT entitlement_revision_check CHECK ((revision >= 1)),
    CONSTRAINT entitlement_revoke_reason_check CHECK ((revoke_reason = ANY (ARRAY['refund'::text, 'dispute'::text]))),
    CONSTRAINT entitlement_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT entitlement_work_buyout_check CHECK (((work_buyout IS NULL) OR commerce.valid_work_buyout(work_buyout))),
    CONSTRAINT entitlement_work_buyout_exclusive CHECK (((work_buyout IS NULL) OR ((content_edition IS NULL) AND (content_post IS NULL)))),
    CONSTRAINT entitlement_work_buyout_subject CHECK (((work_buyout IS NULL) OR ((work_buyout ->> 'workId'::text) = (target_subject_id)::text)))
);


--
-- Name: erasure_progress; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.erasure_progress (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    had_data boolean NOT NULL,
    cursor_id uuid DEFAULT '00000000-0000-0000-0000-000000000000'::uuid NOT NULL,
    phase text DEFAULT 'entitlements'::text NOT NULL,
    blocker text,
    retention_store text,
    retention_fields text[],
    retention_purpose text,
    retention_expires_at timestamp with time zone,
    next_run timestamp with time zone DEFAULT now(),
    dispatch_turn bigint DEFAULT 0 NOT NULL,
    role_partition integer DEFAULT 0 NOT NULL,
    role_generation bigint,
    restricted_role boolean DEFAULT false NOT NULL,
    wait_step integer DEFAULT 0 NOT NULL,
    CONSTRAINT erasure_progress_phase_check CHECK ((phase = ANY (ARRAY['entitlements'::text, 'acquisitions'::text, 'money-observations'::text, 'orders'::text, 'retained'::text, 'resolve'::text, 'pending'::text, 'none'::text, 'erased'::text]))),
    CONSTRAINT erasure_progress_retention_check CHECK ((((retention_store IS NULL) AND (retention_fields IS NULL) AND (retention_purpose IS NULL) AND (retention_expires_at IS NULL)) OR ((retention_store = 'commerce.purchase_order_retained'::text) AND (retention_fields IS NOT NULL) AND (retention_fields = ARRAY['buyer_account_id'::text, 'checkout_url'::text, 'expires_at'::text]) AND (array_position(retention_fields, NULL::text) IS NULL) AND (retention_purpose IS NOT NULL) AND (retention_expires_at IS NOT NULL)))),
    CONSTRAINT erasure_progress_role_partition_check CHECK (((role_partition >= 0) AND (role_partition <= 4096))),
    CONSTRAINT erasure_progress_wait_step_check CHECK (((wait_step >= 0) AND (wait_step <= 6)))
);


--
-- Name: erasure_role; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.erasure_role (
    account_id uuid NOT NULL,
    account_route integer NOT NULL,
    partition_no integer NOT NULL,
    source text NOT NULL,
    locator jsonb NOT NULL,
    CONSTRAINT erasure_role_locator_check CHECK ((octet_length((locator)::text) <= 1024)),
    CONSTRAINT erasure_role_partition_no_check CHECK (((partition_no >= 0) AND (partition_no <= 4095)))
);


--
-- Name: money_observation; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.money_observation (
    route integer NOT NULL,
    order_id uuid NOT NULL,
    buyer_account_id uuid NOT NULL,
    provider_object_id text NOT NULL,
    context text NOT NULL,
    account_namespace text NOT NULL,
    livemode boolean NOT NULL,
    provider_api_version text NOT NULL,
    request_api_version text NOT NULL,
    response_api_version text,
    money_unit jsonb,
    economics_hash text NOT NULL,
    amounts jsonb NOT NULL,
    observed_at timestamp with time zone NOT NULL,
    recorded_at timestamp with time zone NOT NULL,
    transaction_id uuid NOT NULL,
    unit_key text GENERATED ALWAYS AS (COALESCE((money_unit)::text, 'unknown'::text)) STORED NOT NULL,
    CONSTRAINT money_observation_account_namespace_check CHECK ((account_namespace ~ '^[A-Za-z0-9_-]{1,64}$'::text)),
    CONSTRAINT money_observation_amounts_check CHECK ((jsonb_typeof(amounts) = 'object'::text)),
    CONSTRAINT money_observation_check CHECK ((route = ((get_byte(uuid_send(order_id), 10) * 256) + get_byte(uuid_send(order_id), 11)))),
    CONSTRAINT money_observation_check1 CHECK ((route = ((get_byte(uuid_send(buyer_account_id), 10) * 256) + get_byte(uuid_send(buyer_account_id), 11)))),
    CONSTRAINT money_observation_context_check CHECK ((context = ANY (ARRAY['checkout.integration'::text, 'checkout.presentment'::text, 'balance_transaction'::text]))),
    CONSTRAINT money_observation_economics_hash_check CHECK ((economics_hash ~ '^[a-f0-9]{64}$'::text)),
    CONSTRAINT money_observation_money_unit_check CHECK (((money_unit IS NULL) OR (money_unit = ANY (ARRAY['{"system": "stripe-api", "exponent": 0, "factsVersion": "stripe-money-v1"}'::jsonb, '{"system": "stripe-api", "exponent": 2, "factsVersion": "stripe-money-v1"}'::jsonb])))),
    CONSTRAINT money_observation_provider_api_version_check CHECK (((char_length(provider_api_version) >= 10) AND (char_length(provider_api_version) <= 64))),
    CONSTRAINT money_observation_provider_object_id_check CHECK ((provider_object_id ~ '^(cs_|txn_)[A-Za-z0-9_]{1,250}$'::text)),
    CONSTRAINT money_observation_request_api_version_check CHECK (((char_length(request_api_version) >= 10) AND (char_length(request_api_version) <= 64))),
    CONSTRAINT money_observation_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: offer; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.offer (
    route integer NOT NULL,
    offer_id uuid NOT NULL,
    creator_account_id uuid NOT NULL,
    target_subject_id uuid NOT NULL,
    title text NOT NULL,
    currency text NOT NULL,
    unit_amount_minor bigint NOT NULL,
    tax_code text NOT NULL,
    royalty_basis_points integer NOT NULL,
    state text NOT NULL,
    revision integer NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    transaction_id uuid NOT NULL,
    content_edition jsonb,
    money_unit jsonb,
    tax_behavior text,
    content_post jsonb,
    work_buyout jsonb,
    CONSTRAINT offer_check CHECK ((route = ((get_byte(uuid_send(offer_id), 10) * 256) + get_byte(uuid_send(offer_id), 11)))),
    CONSTRAINT offer_check1 CHECK ((route = ((get_byte(uuid_send(creator_account_id), 10) * 256) + get_byte(uuid_send(creator_account_id), 11)))),
    CONSTRAINT offer_content_edition_check CHECK (((content_edition IS NULL) OR commerce.valid_content_edition(content_edition))),
    CONSTRAINT offer_content_post_check CHECK (((content_post IS NULL) OR commerce.valid_content_post(content_post))),
    CONSTRAINT offer_currency_check CHECK ((currency ~ '^[a-z]{3}$'::text)),
    CONSTRAINT offer_edition_creator CHECK (((content_edition IS NULL) OR ((content_edition ->> 'creatorAccountId'::text) = (creator_account_id)::text))),
    CONSTRAINT offer_edition_subject CHECK (((content_edition IS NULL) OR ((content_edition ->> 'targetSubjectId'::text) = (target_subject_id)::text))),
    CONSTRAINT offer_money_unit_check CHECK (((money_unit IS NULL) OR commerce.valid_money_unit(money_unit))),
    CONSTRAINT offer_native_benefit_exclusive CHECK (((content_post IS NULL) OR (content_edition IS NULL))),
    CONSTRAINT offer_post_creator CHECK (((content_post IS NULL) OR ((content_post ->> 'creatorAccountId'::text) = (creator_account_id)::text))),
    CONSTRAINT offer_post_subject CHECK (((content_post IS NULL) OR ((content_post ->> 'targetSubjectId'::text) = (target_subject_id)::text))),
    CONSTRAINT offer_revision_check CHECK ((revision >= 1)),
    CONSTRAINT offer_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT offer_royalty_basis_points_check CHECK (((royalty_basis_points >= 0) AND (royalty_basis_points <= 10000))),
    CONSTRAINT offer_state_check CHECK ((state = ANY (ARRAY['active'::text, 'delisted'::text]))),
    CONSTRAINT offer_tax_behavior_check CHECK (((tax_behavior IS NULL) OR (tax_behavior = 'exclusive'::text))),
    CONSTRAINT offer_tax_code_check CHECK ((tax_code ~ '^txcd_[0-9]{8}$'::text)),
    CONSTRAINT offer_title_check CHECK (((char_length(title) >= 1) AND (char_length(title) <= 200))),
    CONSTRAINT offer_unit_amount_minor_check CHECK (((unit_amount_minor >= 1) AND (unit_amount_minor <= 99999999))),
    CONSTRAINT offer_work_buyout_check CHECK (((work_buyout IS NULL) OR commerce.valid_work_buyout(work_buyout))),
    CONSTRAINT offer_work_buyout_exclusive CHECK (((work_buyout IS NULL) OR ((content_edition IS NULL) AND (content_post IS NULL)))),
    CONSTRAINT offer_work_buyout_subject CHECK (((work_buyout IS NULL) OR ((work_buyout ->> 'workId'::text) = (target_subject_id)::text)))
);


--
-- Name: order_transaction; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.order_transaction (
    route integer NOT NULL,
    order_id uuid NOT NULL,
    balance_transaction_id text NOT NULL,
    kind text NOT NULL,
    source_id text NOT NULL,
    currency text NOT NULL,
    amount_minor bigint NOT NULL,
    fee_minor bigint NOT NULL,
    net_minor bigint NOT NULL,
    fee_details jsonb NOT NULL,
    exchange_rate numeric,
    stripe_created timestamp with time zone NOT NULL,
    recorded_at timestamp with time zone NOT NULL,
    transaction_id uuid NOT NULL,
    CONSTRAINT order_transaction_balance_transaction_id_check CHECK ((balance_transaction_id ~ '^txn_[A-Za-z0-9]{1,250}$'::text)),
    CONSTRAINT order_transaction_check CHECK ((net_minor = (amount_minor - fee_minor))),
    CONSTRAINT order_transaction_check1 CHECK ((route = ((get_byte(uuid_send(order_id), 10) * 256) + get_byte(uuid_send(order_id), 11)))),
    CONSTRAINT order_transaction_currency_check CHECK ((currency ~ '^[a-z]{3}$'::text)),
    CONSTRAINT order_transaction_fee_details_check CHECK ((jsonb_typeof(fee_details) = 'array'::text)),
    CONSTRAINT order_transaction_kind_check CHECK ((kind = ANY (ARRAY['charge'::text, 'refund'::text, 'refund_reversal'::text, 'dispute'::text, 'dispute_reversal'::text]))),
    CONSTRAINT order_transaction_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: payout_statement; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.payout_statement (
    route integer NOT NULL,
    statement_id uuid NOT NULL,
    creator_account_id uuid NOT NULL,
    period text NOT NULL,
    currency text NOT NULL,
    gross_minor bigint DEFAULT 0 NOT NULL,
    tax_minor bigint DEFAULT 0 NOT NULL,
    fee_minor bigint DEFAULT 0 NOT NULL,
    dispute_fee_minor bigint DEFAULT 0 NOT NULL,
    refunds_minor bigint DEFAULT 0 NOT NULL,
    chargebacks_minor bigint DEFAULT 0 NOT NULL,
    net_receipts_minor bigint DEFAULT 0 NOT NULL,
    weighted_net_minor numeric DEFAULT 0 NOT NULL,
    state text DEFAULT 'open'::text NOT NULL,
    paid_at timestamp with time zone,
    paid_reference text,
    revision integer DEFAULT 1 NOT NULL,
    money_unit jsonb,
    CONSTRAINT payout_statement_check CHECK ((net_receipts_minor = ((gross_minor - tax_minor) - fee_minor))),
    CONSTRAINT payout_statement_check1 CHECK ((route = ((get_byte(uuid_send(statement_id), 10) * 256) + get_byte(uuid_send(statement_id), 11)))),
    CONSTRAINT payout_statement_check2 CHECK ((route = ((get_byte(uuid_send(creator_account_id), 10) * 256) + get_byte(uuid_send(creator_account_id), 11)))),
    CONSTRAINT payout_statement_check3 CHECK ((((state = 'open'::text) AND (paid_at IS NULL) AND (paid_reference IS NULL)) OR ((state = 'paid'::text) AND (paid_at IS NOT NULL) AND (paid_reference IS NOT NULL)))),
    CONSTRAINT payout_statement_currency_check CHECK ((currency ~ '^[a-z]{3}$'::text)),
    CONSTRAINT payout_statement_paid_reference_check CHECK (((char_length(btrim(paid_reference)) >= 1) AND (char_length(btrim(paid_reference)) <= 256))),
    CONSTRAINT payout_statement_period_check CHECK ((period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'::text)),
    CONSTRAINT payout_statement_revision_check CHECK ((revision >= 1)),
    CONSTRAINT payout_statement_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT payout_statement_state_check CHECK ((state = ANY (ARRAY['open'::text, 'paid'::text]))),
    CONSTRAINT payout_statement_weighted_net_minor_check CHECK ((weighted_net_minor = trunc(weighted_net_minor)))
);


--
-- Name: prepaid_author_support; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.prepaid_author_support (
    route integer NOT NULL,
    order_id uuid NOT NULL,
    buyer_account_id uuid NOT NULL,
    seller_account_id uuid NOT NULL,
    beneficiary_account_id uuid NOT NULL,
    target_subject_id uuid NOT NULL,
    offer_id uuid NOT NULL,
    offer_revision integer NOT NULL,
    transaction_id uuid NOT NULL,
    term text NOT NULL,
    CONSTRAINT prepaid_author_support_home CHECK (((route = ((get_byte(uuid_send(order_id), 10) * 256) + get_byte(uuid_send(order_id), 11))) AND (SUBSTRING(uuid_send(order_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(buyer_account_id) FROM 11 FOR 2)) AND (SUBSTRING(uuid_send(offer_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(seller_account_id) FROM 11 FOR 2)) AND (buyer_account_id <> seller_account_id) AND (buyer_account_id <> beneficiary_account_id))),
    CONSTRAINT prepaid_author_support_offer_revision_check CHECK ((offer_revision >= 1)),
    CONSTRAINT prepaid_author_support_term_check CHECK ((term = ANY (ARRAY['30-days'::text, '90-days'::text, 'one-year'::text])))
);


--
-- Name: purchase_order; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.purchase_order (
    route integer NOT NULL,
    order_id uuid NOT NULL,
    buyer_account_id uuid NOT NULL,
    offer_id uuid NOT NULL,
    offer_revision integer NOT NULL,
    creator_account_id uuid NOT NULL,
    title text NOT NULL,
    currency text NOT NULL,
    unit_amount_minor bigint NOT NULL,
    tax_code text NOT NULL,
    royalty_basis_points integer NOT NULL,
    settlement text NOT NULL,
    checkout_session_id text,
    checkout_url text,
    checkout_expires_at timestamp with time zone,
    payment_intent_id text,
    observed_at timestamp with time zone,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    revision integer NOT NULL,
    transaction_id uuid NOT NULL,
    amount_tax_minor bigint,
    target_subject_id uuid NOT NULL,
    content_edition jsonb,
    money_unit jsonb,
    tax_behavior text,
    acquisition_release text,
    checkout_minimized_at timestamp with time zone,
    content_post jsonb,
    work_buyout jsonb,
    first_paid_at timestamp with time zone,
    first_paid_transaction_id uuid,
    work_credit_funded_binding text,
    paid_disposition text,
    paid_disposition_at timestamp with time zone,
    CONSTRAINT order_native_benefit_exclusive CHECK (((content_post IS NULL) OR (content_edition IS NULL))),
    CONSTRAINT order_post_creator CHECK (((content_post IS NULL) OR ((content_post ->> 'creatorAccountId'::text) = (creator_account_id)::text))),
    CONSTRAINT order_post_subject CHECK (((content_post IS NULL) OR ((content_post ->> 'targetSubjectId'::text) = (target_subject_id)::text))),
    CONSTRAINT order_work_buyout_exclusive CHECK (((work_buyout IS NULL) OR ((content_edition IS NULL) AND (content_post IS NULL)))),
    CONSTRAINT order_work_buyout_subject CHECK (((work_buyout IS NULL) OR ((work_buyout ->> 'workId'::text) = (target_subject_id)::text))),
    CONSTRAINT purchase_order_acquisition_release_check CHECK ((acquisition_release = ANY (ARRAY['no-creation'::text, 'cancelled-no-charge'::text, 'refunded'::text, 'lost-dispute'::text]))),
    CONSTRAINT purchase_order_amount_tax_minor_check CHECK ((amount_tax_minor >= 0)),
    CONSTRAINT purchase_order_check CHECK ((route = ((get_byte(uuid_send(order_id), 10) * 256) + get_byte(uuid_send(order_id), 11)))),
    CONSTRAINT purchase_order_check1 CHECK ((route = ((get_byte(uuid_send(buyer_account_id), 10) * 256) + get_byte(uuid_send(buyer_account_id), 11)))),
    CONSTRAINT purchase_order_checkout_session_id_check CHECK ((checkout_session_id ~ '^cs_(test|live)_[A-Za-z0-9]{1,250}$'::text)),
    CONSTRAINT purchase_order_checkout_state_check CHECK ((((checkout_session_id IS NULL) AND (checkout_url IS NULL) AND (checkout_expires_at IS NULL) AND (checkout_minimized_at IS NULL)) OR ((checkout_session_id IS NOT NULL) AND (checkout_url IS NOT NULL) AND (checkout_expires_at IS NOT NULL) AND (checkout_minimized_at IS NULL)) OR ((checkout_session_id IS NOT NULL) AND (checkout_url IS NULL) AND (checkout_expires_at IS NULL) AND (checkout_minimized_at IS NOT NULL)))),
    CONSTRAINT purchase_order_content_edition_check CHECK (((content_edition IS NULL) OR commerce.valid_content_edition(content_edition))),
    CONSTRAINT purchase_order_content_post_check CHECK (((content_post IS NULL) OR commerce.valid_content_post(content_post))),
    CONSTRAINT purchase_order_currency_check CHECK ((currency ~ '^[a-z]{3}$'::text)),
    CONSTRAINT purchase_order_edition_creator CHECK (((content_edition IS NULL) OR ((content_edition ->> 'creatorAccountId'::text) = (creator_account_id)::text))),
    CONSTRAINT purchase_order_edition_subject CHECK (((content_edition IS NULL) OR ((content_edition ->> 'targetSubjectId'::text) = (target_subject_id)::text))),
    CONSTRAINT purchase_order_first_paid_check CHECK ((((first_paid_at IS NULL) AND (first_paid_transaction_id IS NULL)) OR ((first_paid_at IS NOT NULL) AND (first_paid_transaction_id IS NOT NULL) AND (settlement = 'paid'::text)))),
    CONSTRAINT purchase_order_money_unit_check CHECK (((money_unit IS NULL) OR commerce.valid_money_unit(money_unit))),
    CONSTRAINT purchase_order_offer_revision_check CHECK ((offer_revision >= 1)),
    CONSTRAINT purchase_order_paid_disposition_check CHECK ((((paid_disposition IS NULL) AND (paid_disposition_at IS NULL)) OR ((paid_disposition IS NOT NULL) AND (paid_disposition = ANY (ARRAY['confirmed'::text, 'refund'::text, 'dispute'::text])) AND (paid_disposition_at IS NOT NULL) AND isfinite(paid_disposition_at) AND (first_paid_at IS NOT NULL)))),
    CONSTRAINT purchase_order_payment_intent_id_check CHECK ((payment_intent_id ~ '^pi_[A-Za-z0-9]{1,250}$'::text)),
    CONSTRAINT purchase_order_revision_check CHECK ((revision >= 1)),
    CONSTRAINT purchase_order_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT purchase_order_royalty_basis_points_check CHECK (((royalty_basis_points >= 0) AND (royalty_basis_points <= 10000))),
    CONSTRAINT purchase_order_settlement_check CHECK ((settlement = ANY (ARRAY['pending'::text, 'paid'::text, 'failed'::text, 'unknown'::text]))),
    CONSTRAINT purchase_order_tax_behavior_check CHECK (((tax_behavior IS NULL) OR (tax_behavior = 'exclusive'::text))),
    CONSTRAINT purchase_order_tax_code_check CHECK ((tax_code ~ '^txcd_[0-9]{8}$'::text)),
    CONSTRAINT purchase_order_title_check CHECK (((char_length(title) >= 1) AND (char_length(title) <= 200))),
    CONSTRAINT purchase_order_unit_amount_minor_check CHECK (((unit_amount_minor >= 1) AND (unit_amount_minor <= 99999999))),
    CONSTRAINT purchase_order_work_buyout_check CHECK (((work_buyout IS NULL) OR commerce.valid_work_buyout(work_buyout))),
    CONSTRAINT purchase_order_work_credit_funded_check CHECK (((work_credit_funded_binding IS NULL) OR ((work_credit_funded_binding ~ '^[a-f0-9]{64}$'::text) AND (work_buyout IS NOT NULL) AND (settlement = 'paid'::text) AND (acquisition_release IS NULL) AND (checkout_session_id IS NULL) AND (payment_intent_id IS NULL) AND (amount_tax_minor IS NULL) AND (observed_at IS NULL))))
);


--
-- Name: purchase_order_retained; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.purchase_order_retained (
    route integer NOT NULL,
    order_id uuid NOT NULL,
    buyer_account_id uuid NOT NULL,
    checkout_url text NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    CONSTRAINT purchase_order_retained_check CHECK ((route = ((get_byte(uuid_send(order_id), 10) * 256) + get_byte(uuid_send(order_id), 11)))),
    CONSTRAINT purchase_order_retained_check1 CHECK ((route = ((get_byte(uuid_send(buyer_account_id), 10) * 256) + get_byte(uuid_send(buyer_account_id), 11)))),
    CONSTRAINT purchase_order_retained_expires_at_check CHECK (isfinite(expires_at))
);


--
-- Name: purchase_order_retention_policy; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.purchase_order_retention_policy (
    route integer NOT NULL,
    order_id uuid NOT NULL,
    buyer_account_id uuid NOT NULL,
    fields text[] NOT NULL,
    purpose text NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    CONSTRAINT purchase_order_retention_policy_check CHECK ((route = ((get_byte(uuid_send(order_id), 10) * 256) + get_byte(uuid_send(order_id), 11)))),
    CONSTRAINT purchase_order_retention_policy_check1 CHECK ((route = ((get_byte(uuid_send(buyer_account_id), 10) * 256) + get_byte(uuid_send(buyer_account_id), 11)))),
    CONSTRAINT purchase_order_retention_policy_expires_at_check CHECK (isfinite(expires_at)),
    CONSTRAINT purchase_order_retention_policy_fields_check CHECK (((fields = ARRAY['buyer_account_id'::text, 'checkout_url'::text, 'expires_at'::text]) AND (array_position(fields, NULL::text) IS NULL))),
    CONSTRAINT purchase_order_retention_policy_purpose_check CHECK (((char_length(purpose) >= 1) AND (char_length(purpose) <= 200)))
);


--
-- Name: royalty_line; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.royalty_line (
    route integer NOT NULL,
    balance_transaction_id text NOT NULL,
    creator_account_id uuid NOT NULL,
    order_id uuid NOT NULL,
    offer_id uuid NOT NULL,
    kind text NOT NULL,
    currency text NOT NULL,
    gross_minor bigint NOT NULL,
    tax_minor bigint NOT NULL,
    fee_minor bigint NOT NULL,
    dispute_fee_minor bigint NOT NULL,
    net_receipts_minor bigint NOT NULL,
    royalty_basis_points integer NOT NULL,
    period text NOT NULL,
    statement_id uuid NOT NULL,
    stripe_created timestamp with time zone DEFAULT now() NOT NULL,
    recorded_at timestamp with time zone NOT NULL,
    money_unit jsonb,
    CONSTRAINT royalty_line_balance_transaction_id_check CHECK ((balance_transaction_id ~ '^txn_[A-Za-z0-9]{1,250}$'::text)),
    CONSTRAINT royalty_line_check CHECK ((net_receipts_minor = ((gross_minor - tax_minor) - fee_minor))),
    CONSTRAINT royalty_line_check1 CHECK ((route = ((get_byte(uuid_send(creator_account_id), 10) * 256) + get_byte(uuid_send(creator_account_id), 11)))),
    CONSTRAINT royalty_line_check2 CHECK ((route = ((get_byte(uuid_send(statement_id), 10) * 256) + get_byte(uuid_send(statement_id), 11)))),
    CONSTRAINT royalty_line_check3 CHECK ((route = ((get_byte(uuid_send(offer_id), 10) * 256) + get_byte(uuid_send(offer_id), 11)))),
    CONSTRAINT royalty_line_currency_check CHECK ((currency ~ '^[a-z]{3}$'::text)),
    CONSTRAINT royalty_line_kind_check CHECK ((kind = ANY (ARRAY['charge'::text, 'refund'::text, 'refund_reversal'::text, 'dispute'::text, 'dispute_reversal'::text]))),
    CONSTRAINT royalty_line_period_check CHECK ((period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'::text)),
    CONSTRAINT royalty_line_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT royalty_line_royalty_basis_points_check CHECK (((royalty_basis_points >= 0) AND (royalty_basis_points <= 10000)))
);


--
-- Name: subject_offer_bootstrap; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.subject_offer_bootstrap (
    partition_no integer NOT NULL,
    frontier text NOT NULL,
    version bigint DEFAULT 1 NOT NULL,
    ready boolean DEFAULT false NOT NULL,
    CONSTRAINT subject_offer_bootstrap_partition_no_check CHECK ((partition_no = 0))
);


--
-- Name: subject_offer_reference; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.subject_offer_reference (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    offer_id uuid NOT NULL,
    original_subject_id uuid NOT NULL,
    source_revision integer NOT NULL,
    identity_epoch bigint NOT NULL,
    listed boolean NOT NULL,
    version bigint DEFAULT 1 NOT NULL,
    CONSTRAINT subject_offer_reference_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT subject_offer_reference_identity_epoch_check CHECK ((identity_epoch > 0)),
    CONSTRAINT subject_offer_reference_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT subject_offer_reference_source_revision_check CHECK ((source_revision > 0))
);


--
-- Name: subject_offer_work; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.subject_offer_work (
    partition_no integer NOT NULL,
    source_id uuid NOT NULL,
    identity_epoch bigint NOT NULL,
    wake_position bigint NOT NULL,
    terminal_slot integer DEFAULT 0 NOT NULL,
    after_offer uuid DEFAULT '00000000-0000-0000-0000-000000000000'::uuid NOT NULL,
    next_run timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    lease uuid,
    wait_step integer DEFAULT 0 NOT NULL,
    CONSTRAINT subject_offer_work_check CHECK ((partition_no = (((get_byte(uuid_send(source_id), 10) * 256) + get_byte(uuid_send(source_id), 11)) >> 4))),
    CONSTRAINT subject_offer_work_check1 CHECK (((identity_epoch > 0) OR ((terminal_slot = 0) AND (after_offer = '00000000-0000-0000-0000-000000000000'::uuid)))),
    CONSTRAINT subject_offer_work_identity_epoch_check CHECK ((identity_epoch >= 0)),
    CONSTRAINT subject_offer_work_partition_no_check CHECK (((partition_no >= 0) AND (partition_no <= 4095))),
    CONSTRAINT subject_offer_work_terminal_slot_check CHECK (((terminal_slot >= 0) AND (terminal_slot <= 1))),
    CONSTRAINT subject_offer_work_wait_step_check CHECK (((wait_step >= 0) AND (wait_step <= 9))),
    CONSTRAINT subject_offer_work_wake_position_check CHECK ((wake_position > 0))
);


--
-- Name: test_asset_command; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.test_asset_command (
    book_id text NOT NULL,
    actor_id uuid NOT NULL,
    command_key text NOT NULL,
    fingerprint text NOT NULL,
    receipt jsonb NOT NULL,
    CONSTRAINT test_asset_command_book_id_check CHECK ((book_id ~~ 'test:%'::text))
);


--
-- Name: test_asset_listing; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.test_asset_listing (
    book_id text NOT NULL,
    offer_id text NOT NULL,
    definition text NOT NULL,
    revision integer NOT NULL,
    price bigint NOT NULL,
    active boolean NOT NULL,
    sale jsonb,
    CONSTRAINT test_asset_listing_book_id_check CHECK ((book_id ~~ 'test:%'::text)),
    CONSTRAINT test_asset_listing_price_check CHECK ((price > 0)),
    CONSTRAINT test_asset_listing_revision_check CHECK ((revision > 0))
);


--
-- Name: test_asset_order; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.test_asset_order (
    book_id text NOT NULL,
    order_id uuid NOT NULL,
    buyer_id uuid NOT NULL,
    seller_id uuid NOT NULL,
    offer_id text NOT NULL,
    capture jsonb NOT NULL,
    gross bigint NOT NULL,
    refunded bigint DEFAULT 0 NOT NULL,
    revision integer DEFAULT 1 NOT NULL,
    charge_tx uuid NOT NULL,
    adjustments jsonb DEFAULT '[]'::jsonb NOT NULL,
    settlement jsonb,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    support jsonb,
    CONSTRAINT test_asset_order_book_id_check CHECK ((book_id ~~ 'test:%'::text)),
    CONSTRAINT test_asset_order_check CHECK (((refunded >= 0) AND (refunded <= gross))),
    CONSTRAINT test_asset_order_check1 CHECK ((buyer_id <> seller_id)),
    CONSTRAINT test_asset_order_check2 CHECK (((settlement IS NULL) OR (refunded < gross))),
    CONSTRAINT test_asset_order_gross_check CHECK ((gross > 0)),
    CONSTRAINT test_asset_order_revision_check CHECK ((revision > 0))
);


--
-- Name: test_asset_submission; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.test_asset_submission (
    book_id text NOT NULL,
    submission_id uuid NOT NULL,
    owner_id uuid NOT NULL,
    proposal jsonb NOT NULL,
    stamp text NOT NULL,
    creators uuid[] NOT NULL,
    accepted uuid[] NOT NULL,
    capacity bigint NOT NULL,
    received bigint DEFAULT 0 NOT NULL,
    withdrawn boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    reviewed_at timestamp with time zone,
    review_note text,
    replaces_id uuid,
    review_queue text GENERATED ALWAYS AS (
CASE
    WHEN (review_note IS NOT NULL) THEN 'changes'::text
    WHEN (reviewed_at IS NOT NULL) THEN 'approved'::text
    WHEN ((received = capacity) AND (accepted @> creators)) THEN 'ready'::text
    ELSE 'incomplete'::text
END) STORED,
    CONSTRAINT test_asset_submission_book_id_check CHECK ((book_id ~~ 'test:%'::text)),
    CONSTRAINT test_asset_submission_capacity_check CHECK ((capacity > 0)),
    CONSTRAINT test_asset_submission_check CHECK (((received >= 0) AND (received <= capacity))),
    CONSTRAINT test_asset_submission_review CHECK (((review_note IS NULL) OR ((reviewed_at IS NOT NULL) AND ((length(review_note) >= 1) AND (length(review_note) <= 1000)))))
);


--
-- Name: test_asset_upload; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.test_asset_upload (
    book_id text NOT NULL,
    submission_id uuid NOT NULL,
    sha256 text NOT NULL,
    byte_offset bigint NOT NULL,
    body bytea NOT NULL,
    CONSTRAINT test_asset_upload_body_check CHECK (((octet_length(body) >= 1) AND (octet_length(body) <= 262144))),
    CONSTRAINT test_asset_upload_byte_offset_check CHECK ((byte_offset >= 0))
);


--
-- Name: test_book_command; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.test_book_command (
    book_id text NOT NULL,
    account_id uuid NOT NULL,
    operation text NOT NULL,
    intent text NOT NULL
);


--
-- Name: test_book_entry; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.test_book_entry (
    book_id text NOT NULL,
    giveaway_id text NOT NULL,
    reader_id uuid NOT NULL,
    ticket uuid NOT NULL,
    slot integer NOT NULL,
    claimed_at timestamp with time zone,
    CONSTRAINT test_book_entry_slot_check CHECK ((slot > 0))
);


--
-- Name: test_book_giveaway; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.test_book_giveaway (
    book_id text NOT NULL,
    giveaway_id text NOT NULL,
    approval text NOT NULL,
    review text NOT NULL,
    terms text NOT NULL,
    copies integer NOT NULL,
    starts_at timestamp with time zone NOT NULL,
    ends_at timestamp with time zone NOT NULL,
    entries integer DEFAULT 0 NOT NULL,
    drawn_at timestamp with time zone,
    winners uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    claimed integer DEFAULT 0 NOT NULL,
    CONSTRAINT test_book_giveaway_book_id_check CHECK ((book_id ~~ 'test:%'::text)),
    CONSTRAINT test_book_giveaway_check CHECK ((ends_at > starts_at)),
    CONSTRAINT test_book_giveaway_check1 CHECK (((claimed >= 0) AND (claimed <= cardinality(winners)))),
    CONSTRAINT test_book_giveaway_check2 CHECK ((((drawn_at IS NULL) AND (cardinality(winners) = 0)) OR ((drawn_at IS NOT NULL) AND (drawn_at >= ends_at) AND (cardinality(winners) = LEAST(entries, copies))))),
    CONSTRAINT test_book_giveaway_copies_check CHECK (((copies >= 1) AND (copies <= 100))),
    CONSTRAINT test_book_giveaway_entries_check CHECK ((entries >= 0))
);


--
-- Name: test_subscription; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.test_subscription (
    book_id text NOT NULL,
    product text NOT NULL,
    subscription_id uuid NOT NULL,
    buyer_id uuid NOT NULL,
    plan_id text NOT NULL,
    terms jsonb NOT NULL,
    revision integer DEFAULT 1 NOT NULL,
    renewal_consent boolean NOT NULL,
    cancelled_at timestamp with time zone,
    starts_at timestamp with time zone NOT NULL,
    ends_at timestamp with time zone NOT NULL,
    renew_before timestamp with time zone NOT NULL,
    period_id uuid NOT NULL,
    CONSTRAINT test_subscription_book_id_check CHECK ((book_id ~~ 'test:%'::text)),
    CONSTRAINT test_subscription_check CHECK ((renew_before > ends_at)),
    CONSTRAINT test_subscription_check1 CHECK ((starts_at < ends_at)),
    CONSTRAINT test_subscription_check2 CHECK (((cancelled_at IS NULL) OR (NOT renewal_consent))),
    CONSTRAINT test_subscription_revision_check CHECK ((revision > 0))
);


--
-- Name: test_subscription_claim; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.test_subscription_claim (
    book_id text NOT NULL,
    product text NOT NULL,
    buyer_id uuid NOT NULL,
    target text NOT NULL,
    period_id uuid NOT NULL,
    subscription_id uuid NOT NULL,
    benefit_key text NOT NULL,
    binding text NOT NULL,
    claimed_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: test_subscription_period; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.test_subscription_period (
    book_id text NOT NULL,
    product text NOT NULL,
    subscription_id uuid NOT NULL,
    period_id uuid NOT NULL,
    starts_at timestamp with time zone NOT NULL,
    ends_at timestamp with time zone NOT NULL,
    charge_tx uuid NOT NULL,
    settlement jsonb NOT NULL,
    CONSTRAINT test_subscription_period_check CHECK ((starts_at < ends_at))
);


--
-- Name: work_programme_assignment; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.work_programme_assignment (
    route integer NOT NULL,
    work_id uuid NOT NULL,
    programme_id uuid NOT NULL,
    assignment_id uuid NOT NULL,
    catalogue_id uuid NOT NULL,
    publication_revision_id uuid NOT NULL,
    occurrence_id uuid NOT NULL,
    body_language text NOT NULL,
    target_post_id uuid NOT NULL,
    target_revision_id uuid NOT NULL,
    target_sha256 text NOT NULL,
    state text NOT NULL,
    revision bigint NOT NULL,
    publisher_authority_id uuid,
    publisher_authority_revision bigint,
    CONSTRAINT work_programme_assignment_body_language_check CHECK (((char_length(body_language) >= 1) AND (char_length(body_language) <= 63))),
    CONSTRAINT work_programme_assignment_content_home CHECK (((SUBSTRING(uuid_send(catalogue_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(publication_revision_id) FROM 11 FOR 2)) AND (SUBSTRING(uuid_send(catalogue_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(occurrence_id) FROM 11 FOR 2)) AND (SUBSTRING(uuid_send(target_post_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(target_revision_id) FROM 11 FOR 2)))),
    CONSTRAINT work_programme_assignment_home CHECK (((route = ((get_byte(uuid_send(work_id), 10) * 256) + get_byte(uuid_send(work_id), 11))) AND (route = ((get_byte(uuid_send(programme_id), 10) * 256) + get_byte(uuid_send(programme_id), 11))) AND (route = ((get_byte(uuid_send(assignment_id), 10) * 256) + get_byte(uuid_send(assignment_id), 11))))),
    CONSTRAINT work_programme_assignment_publisher_revision CHECK ((((publisher_authority_id IS NULL) AND (publisher_authority_revision IS NULL)) OR ((publisher_authority_id IS NOT NULL) AND (publisher_authority_revision IS NOT NULL) AND (publisher_authority_revision > 0)))),
    CONSTRAINT work_programme_assignment_revision_check CHECK ((revision > 0)),
    CONSTRAINT work_programme_assignment_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT work_programme_assignment_state_check CHECK ((state = ANY (ARRAY['eligible'::text, 'revoked'::text]))),
    CONSTRAINT work_programme_assignment_target_sha256_check CHECK ((target_sha256 ~ '^[a-f0-9]{64}$'::text))
);


--
-- Name: work_programme_publisher_authority; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.work_programme_publisher_authority (
    route integer NOT NULL,
    work_id uuid NOT NULL,
    programme_id uuid NOT NULL,
    authority_id uuid NOT NULL,
    catalogue_id uuid NOT NULL,
    publication_revision_id uuid CONSTRAINT work_programme_publisher_autho_publication_revision_id_not_null NOT NULL,
    occurrence_id uuid NOT NULL,
    body_language text NOT NULL,
    target_post_id uuid NOT NULL,
    target_revision_id uuid NOT NULL,
    target_sha256 text NOT NULL,
    state text NOT NULL,
    revision bigint NOT NULL,
    CONSTRAINT work_programme_publisher_authority_body_language_check CHECK (((char_length(body_language) >= 1) AND (char_length(body_language) <= 63))),
    CONSTRAINT work_programme_publisher_authority_content_home CHECK (((SUBSTRING(uuid_send(catalogue_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(publication_revision_id) FROM 11 FOR 2)) AND (SUBSTRING(uuid_send(catalogue_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(occurrence_id) FROM 11 FOR 2)) AND (SUBSTRING(uuid_send(target_post_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(target_revision_id) FROM 11 FOR 2)))),
    CONSTRAINT work_programme_publisher_authority_home CHECK (((route = ((get_byte(uuid_send(work_id), 10) * 256) + get_byte(uuid_send(work_id), 11))) AND (route = ((get_byte(uuid_send(programme_id), 10) * 256) + get_byte(uuid_send(programme_id), 11))) AND (route = ((get_byte(uuid_send(authority_id), 10) * 256) + get_byte(uuid_send(authority_id), 11))))),
    CONSTRAINT work_programme_publisher_authority_revision_check CHECK ((revision > 0)),
    CONSTRAINT work_programme_publisher_authority_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT work_programme_publisher_authority_state_check CHECK ((state = ANY (ARRAY['authorized'::text, 'revoked'::text]))),
    CONSTRAINT work_programme_publisher_authority_target_sha256_check CHECK ((target_sha256 ~ '^[a-f0-9]{64}$'::text))
);


--
-- Name: work_subscription_renewal_attempt; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.work_subscription_renewal_attempt (
    route integer NOT NULL,
    subscription_id uuid NOT NULL,
    starts_at timestamp with time zone NOT NULL,
    ends_at timestamp with time zone NOT NULL,
    provider_key text NOT NULL,
    transaction_id uuid NOT NULL,
    previous_payment_transaction_id uuid CONSTRAINT work_subscription_renewal_a_previous_payment_transacti_not_null NOT NULL,
    CONSTRAINT work_subscription_renewal_attempt_period CHECK ((isfinite(starts_at) AND isfinite(ends_at) AND (starts_at < ends_at))),
    CONSTRAINT work_subscription_renewal_attempt_provider_key_check CHECK ((provider_key ~ '^work-renewal-v1:[a-f0-9]{64}$'::text))
);


--
-- Name: work_subscription_renewal_state; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.work_subscription_renewal_state (
    route integer NOT NULL,
    subscription_id uuid NOT NULL,
    buyer_account_id uuid NOT NULL,
    creator_account_id uuid NOT NULL,
    terms jsonb NOT NULL,
    consent_transaction_id uuid NOT NULL,
    latest_payment_transaction_id uuid CONSTRAINT work_subscription_renewal_s_latest_payment_transaction_not_null NOT NULL,
    latest_movement_id text NOT NULL,
    latest_starts_at timestamp with time zone NOT NULL,
    latest_ends_at timestamp with time zone NOT NULL,
    latest_kind text NOT NULL,
    latest_usable boolean NOT NULL,
    pending_starts_at timestamp with time zone,
    cancelled_transaction_id uuid,
    cancelled_at timestamp with time zone,
    CONSTRAINT work_subscription_renewal_state_cancellation CHECK ((((cancelled_transaction_id IS NULL) AND (cancelled_at IS NULL)) OR ((cancelled_transaction_id IS NOT NULL) AND (cancelled_at IS NOT NULL) AND isfinite(cancelled_at)))),
    CONSTRAINT work_subscription_renewal_state_home CHECK (((route = ((get_byte(uuid_send(subscription_id), 10) * 256) + get_byte(uuid_send(subscription_id), 11))) AND (route = ((get_byte(uuid_send(buyer_account_id), 10) * 256) + get_byte(uuid_send(buyer_account_id), 11))) AND (buyer_account_id <> creator_account_id))),
    CONSTRAINT work_subscription_renewal_state_latest_kind_check CHECK ((latest_kind = ANY (ARRAY['initial'::text, 'renewal'::text]))),
    CONSTRAINT work_subscription_renewal_state_latest_movement_id_check CHECK (((octet_length(latest_movement_id) >= 1) AND (octet_length(latest_movement_id) <= 256))),
    CONSTRAINT work_subscription_renewal_state_period CHECK ((isfinite(latest_starts_at) AND isfinite(latest_ends_at) AND (latest_starts_at < latest_ends_at) AND ((pending_starts_at IS NULL) OR (pending_starts_at = latest_ends_at)))),
    CONSTRAINT work_subscription_renewal_state_terms CHECK (((jsonb_typeof(terms) = 'object'::text) AND (octet_length((terms)::text) <= 2048) AND (((terms -> 'livemode'::text) = 'false'::jsonb) IS TRUE) AND (((terms ->> 'providerNamespace'::text) = 'rezics-work-subscription-test'::text) IS TRUE) AND (((terms ->> 'subscriptionId'::text) = (subscription_id)::text) IS TRUE) AND (((terms ->> 'buyerAccountId'::text) = (buyer_account_id)::text) IS TRUE) AND (((terms ->> 'creatorAccountId'::text) = (creator_account_id)::text) IS TRUE) AND ((length((terms ->> 'consentRevision'::text)) > 0) IS TRUE)))
);


--
-- Name: work_upgrade_credit; Type: TABLE; Schema: commerce; Owner: -
--

CREATE TABLE commerce.work_upgrade_credit (
    route integer NOT NULL,
    order_id uuid NOT NULL,
    buyer_account_id uuid NOT NULL,
    ordinal bigint NOT NULL,
    source_order_id uuid NOT NULL,
    work_id uuid NOT NULL,
    programme_id uuid NOT NULL,
    chapter_id uuid NOT NULL,
    source_order_revision integer NOT NULL,
    source_entitlement_id uuid NOT NULL,
    source_entitlement_revision integer NOT NULL,
    settlement_evidence_id text NOT NULL,
    chapter_binding_revision text NOT NULL,
    credit_minor bigint NOT NULL,
    state text NOT NULL,
    CONSTRAINT work_upgrade_credit_chapter_binding_revision_check CHECK (((char_length(chapter_binding_revision) >= 1) AND (char_length(chapter_binding_revision) <= 256))),
    CONSTRAINT work_upgrade_credit_credit_minor_check CHECK (((credit_minor >= 1) AND (credit_minor <= 99999999))),
    CONSTRAINT work_upgrade_credit_ordinal_check CHECK ((ordinal > 0)),
    CONSTRAINT work_upgrade_credit_settlement_evidence_id_check CHECK (((char_length(settlement_evidence_id) >= 1) AND (char_length(settlement_evidence_id) <= 256))),
    CONSTRAINT work_upgrade_credit_source_entitlement_revision_check CHECK ((source_entitlement_revision > 0)),
    CONSTRAINT work_upgrade_credit_source_home CHECK (((route = ((get_byte(uuid_send(buyer_account_id), 10) * 256) + get_byte(uuid_send(buyer_account_id), 11))) AND (route = ((get_byte(uuid_send(source_order_id), 10) * 256) + get_byte(uuid_send(source_order_id), 11))) AND (route = ((get_byte(uuid_send(source_entitlement_id), 10) * 256) + get_byte(uuid_send(source_entitlement_id), 11))) AND (order_id <> source_order_id))),
    CONSTRAINT work_upgrade_credit_source_order_revision_check CHECK ((source_order_revision > 0)),
    CONSTRAINT work_upgrade_credit_state_check CHECK ((state = ANY (ARRAY['reserved'::text, 'consumed'::text, 'released'::text])))
);


--
-- Name: benefit_acquisition benefit_acquisition_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.benefit_acquisition
    ADD CONSTRAINT benefit_acquisition_pkey PRIMARY KEY (route, buyer_account_id, benefit);


--
-- Name: buyer_payment_method buyer_payment_method_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.buyer_payment_method
    ADD CONSTRAINT buyer_payment_method_pkey PRIMARY KEY (route, buyer_account_id, provider_namespace, livemode, method_id);


--
-- Name: buyer_payment_method buyer_payment_method_provider_namespace_livemode_payment_me_key; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.buyer_payment_method
    ADD CONSTRAINT buyer_payment_method_provider_namespace_livemode_payment_me_key UNIQUE (provider_namespace, livemode, payment_method_id);


--
-- Name: buyer_payment_method buyer_payment_method_route_buyer_account_id_provider_namesp_key; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.buyer_payment_method
    ADD CONSTRAINT buyer_payment_method_route_buyer_account_id_provider_namesp_key UNIQUE (route, buyer_account_id, provider_namespace, livemode, setup_id);


--
-- Name: buyer_payment_profile buyer_payment_profile_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.buyer_payment_profile
    ADD CONSTRAINT buyer_payment_profile_pkey PRIMARY KEY (route, buyer_account_id, provider_namespace, livemode);


--
-- Name: buyer_payment_profile buyer_payment_profile_provider_namespace_livemode_customer__key; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.buyer_payment_profile
    ADD CONSTRAINT buyer_payment_profile_provider_namespace_livemode_customer__key UNIQUE (provider_namespace, livemode, customer_id);


--
-- Name: buyer_payment_profile buyer_payment_profile_route_buyer_account_id_provider_names_key; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.buyer_payment_profile
    ADD CONSTRAINT buyer_payment_profile_route_buyer_account_id_provider_names_key UNIQUE (route, buyer_account_id, provider_namespace, livemode, profile_revision);


--
-- Name: buyer_payment_setup buyer_payment_setup_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.buyer_payment_setup
    ADD CONSTRAINT buyer_payment_setup_pkey PRIMARY KEY (route, buyer_account_id, provider_namespace, livemode, setup_id);


--
-- Name: buyer_payment_setup buyer_payment_setup_provider_namespace_livemode_setup_inten_key; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.buyer_payment_setup
    ADD CONSTRAINT buyer_payment_setup_provider_namespace_livemode_setup_inten_key UNIQUE (provider_namespace, livemode, setup_intent_id);


--
-- Name: buyer_payment_setup buyer_payment_setup_route_buyer_account_id_provider_namespa_key; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.buyer_payment_setup
    ADD CONSTRAINT buyer_payment_setup_route_buyer_account_id_provider_namespa_key UNIQUE (route, buyer_account_id, provider_namespace, livemode, request_key_hash);


--
-- Name: checkout_creation_attempt checkout_creation_attempt_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.checkout_creation_attempt
    ADD CONSTRAINT checkout_creation_attempt_pkey PRIMARY KEY (route, order_id);


--
-- Name: checkout_work checkout_work_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.checkout_work
    ADD CONSTRAINT checkout_work_pkey PRIMARY KEY (trigger_key);


--
-- Name: creator_sale_admission_recovery creator_sale_admission_recovery_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.creator_sale_admission_recovery
    ADD CONSTRAINT creator_sale_admission_recovery_pkey PRIMARY KEY (partition_no, "position", event_seq);


--
-- Name: creator_sale creator_sale_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.creator_sale
    ADD CONSTRAINT creator_sale_pkey PRIMARY KEY (route, creator_account_id, order_id);


--
-- Name: creator_sale_receipt creator_sale_receipt_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.creator_sale_receipt
    ADD CONSTRAINT creator_sale_receipt_pkey PRIMARY KEY (partition_no, "position", event_seq);


--
-- Name: creator_sale_work creator_sale_work_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.creator_sale_work
    ADD CONSTRAINT creator_sale_work_pkey PRIMARY KEY (route, order_id);


--
-- Name: creator_sales_frontier creator_sales_frontier_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.creator_sales_frontier
    ADD CONSTRAINT creator_sales_frontier_pkey PRIMARY KEY (partition_no);


--
-- Name: creator_sales_sweep creator_sales_sweep_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.creator_sales_sweep
    ADD CONSTRAINT creator_sales_sweep_pkey PRIMARY KEY (partition_no);


--
-- Name: entitlement entitlement_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.entitlement
    ADD CONSTRAINT entitlement_pkey PRIMARY KEY (route, entitlement_id);


--
-- Name: entitlement entitlement_route_order_id_key; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.entitlement
    ADD CONSTRAINT entitlement_route_order_id_key UNIQUE (route, order_id);


--
-- Name: erasure_progress erasure_progress_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.erasure_progress
    ADD CONSTRAINT erasure_progress_pkey PRIMARY KEY (route, account_id);


--
-- Name: erasure_role erasure_role_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.erasure_role
    ADD CONSTRAINT erasure_role_pkey PRIMARY KEY (account_id, source, partition_no, locator);


--
-- Name: money_observation money_observation_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.money_observation
    ADD CONSTRAINT money_observation_pkey PRIMARY KEY (route, order_id, provider_object_id, context, account_namespace, livemode, provider_api_version, unit_key, economics_hash);


--
-- Name: offer offer_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.offer
    ADD CONSTRAINT offer_pkey PRIMARY KEY (route, offer_id);


--
-- Name: order_transaction order_transaction_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.order_transaction
    ADD CONSTRAINT order_transaction_pkey PRIMARY KEY (route, balance_transaction_id);


--
-- Name: payout_statement payout_statement_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.payout_statement
    ADD CONSTRAINT payout_statement_pkey PRIMARY KEY (route, statement_id);


--
-- Name: payout_statement payout_statement_route_creator_account_id_period_currency_key; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.payout_statement
    ADD CONSTRAINT payout_statement_route_creator_account_id_period_currency_key UNIQUE (route, creator_account_id, period, currency);


--
-- Name: prepaid_author_support prepaid_author_support_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.prepaid_author_support
    ADD CONSTRAINT prepaid_author_support_pkey PRIMARY KEY (route, order_id);


--
-- Name: purchase_order purchase_order_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.purchase_order
    ADD CONSTRAINT purchase_order_pkey PRIMARY KEY (route, order_id);


--
-- Name: purchase_order_retained purchase_order_retained_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.purchase_order_retained
    ADD CONSTRAINT purchase_order_retained_pkey PRIMARY KEY (route, order_id);


--
-- Name: purchase_order_retention_policy purchase_order_retention_policy_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.purchase_order_retention_policy
    ADD CONSTRAINT purchase_order_retention_policy_pkey PRIMARY KEY (route, order_id);


--
-- Name: royalty_line royalty_line_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.royalty_line
    ADD CONSTRAINT royalty_line_pkey PRIMARY KEY (route, balance_transaction_id);


--
-- Name: subject_offer_bootstrap subject_offer_bootstrap_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.subject_offer_bootstrap
    ADD CONSTRAINT subject_offer_bootstrap_pkey PRIMARY KEY (partition_no);


--
-- Name: subject_offer_reference subject_offer_reference_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.subject_offer_reference
    ADD CONSTRAINT subject_offer_reference_pkey PRIMARY KEY (route, subject_id, offer_id);


--
-- Name: subject_offer_work subject_offer_work_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.subject_offer_work
    ADD CONSTRAINT subject_offer_work_pkey PRIMARY KEY (partition_no, source_id, identity_epoch);


--
-- Name: test_asset_command test_asset_command_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.test_asset_command
    ADD CONSTRAINT test_asset_command_pkey PRIMARY KEY (book_id, actor_id, command_key);


--
-- Name: test_asset_listing test_asset_listing_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.test_asset_listing
    ADD CONSTRAINT test_asset_listing_pkey PRIMARY KEY (book_id, offer_id);


--
-- Name: test_asset_order test_asset_order_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.test_asset_order
    ADD CONSTRAINT test_asset_order_pkey PRIMARY KEY (book_id, order_id);


--
-- Name: test_asset_submission test_asset_submission_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.test_asset_submission
    ADD CONSTRAINT test_asset_submission_pkey PRIMARY KEY (book_id, submission_id);


--
-- Name: test_asset_upload test_asset_upload_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.test_asset_upload
    ADD CONSTRAINT test_asset_upload_pkey PRIMARY KEY (book_id, submission_id, sha256, byte_offset);


--
-- Name: test_book_command test_book_command_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.test_book_command
    ADD CONSTRAINT test_book_command_pkey PRIMARY KEY (book_id, account_id, operation);


--
-- Name: test_book_entry test_book_entry_book_id_giveaway_id_slot_key; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.test_book_entry
    ADD CONSTRAINT test_book_entry_book_id_giveaway_id_slot_key UNIQUE (book_id, giveaway_id, slot);


--
-- Name: test_book_entry test_book_entry_book_id_giveaway_id_ticket_key; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.test_book_entry
    ADD CONSTRAINT test_book_entry_book_id_giveaway_id_ticket_key UNIQUE (book_id, giveaway_id, ticket);


--
-- Name: test_book_entry test_book_entry_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.test_book_entry
    ADD CONSTRAINT test_book_entry_pkey PRIMARY KEY (book_id, giveaway_id, reader_id);


--
-- Name: test_book_giveaway test_book_giveaway_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.test_book_giveaway
    ADD CONSTRAINT test_book_giveaway_pkey PRIMARY KEY (book_id, giveaway_id);


--
-- Name: test_subscription_claim test_subscription_claim_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.test_subscription_claim
    ADD CONSTRAINT test_subscription_claim_pkey PRIMARY KEY (book_id, product, buyer_id, target);


--
-- Name: test_subscription_period test_subscription_period_book_id_product_subscription_id_st_key; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.test_subscription_period
    ADD CONSTRAINT test_subscription_period_book_id_product_subscription_id_st_key UNIQUE (book_id, product, subscription_id, starts_at);


--
-- Name: test_subscription_period test_subscription_period_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.test_subscription_period
    ADD CONSTRAINT test_subscription_period_pkey PRIMARY KEY (book_id, product, period_id);


--
-- Name: test_subscription test_subscription_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.test_subscription
    ADD CONSTRAINT test_subscription_pkey PRIMARY KEY (book_id, product, subscription_id);


--
-- Name: work_programme_assignment work_programme_assignment_identity; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.work_programme_assignment
    ADD CONSTRAINT work_programme_assignment_identity UNIQUE (route, assignment_id);


--
-- Name: work_programme_assignment work_programme_assignment_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.work_programme_assignment
    ADD CONSTRAINT work_programme_assignment_pkey PRIMARY KEY (route, work_id, programme_id, catalogue_id, publication_revision_id, occurrence_id, body_language);


--
-- Name: work_programme_publisher_authority work_programme_publisher_authority_binding; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.work_programme_publisher_authority
    ADD CONSTRAINT work_programme_publisher_authority_binding UNIQUE (route, authority_id, work_id, programme_id, catalogue_id, publication_revision_id, occurrence_id, body_language, target_post_id, target_revision_id, target_sha256);


--
-- Name: work_programme_publisher_authority work_programme_publisher_authority_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.work_programme_publisher_authority
    ADD CONSTRAINT work_programme_publisher_authority_pkey PRIMARY KEY (route, authority_id);


--
-- Name: work_subscription_renewal_attempt work_subscription_renewal_attempt_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.work_subscription_renewal_attempt
    ADD CONSTRAINT work_subscription_renewal_attempt_pkey PRIMARY KEY (route, subscription_id, starts_at);


--
-- Name: work_subscription_renewal_state work_subscription_renewal_state_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.work_subscription_renewal_state
    ADD CONSTRAINT work_subscription_renewal_state_pkey PRIMARY KEY (route, subscription_id);


--
-- Name: work_upgrade_credit work_upgrade_credit_pkey; Type: CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.work_upgrade_credit
    ADD CONSTRAINT work_upgrade_credit_pkey PRIMARY KEY (route, order_id, source_order_id);


--
-- Name: benefit_acquisition_account_page; Type: INDEX; Schema: commerce; Owner: -
--

CREATE UNIQUE INDEX benefit_acquisition_account_page ON commerce.benefit_acquisition USING btree (route, buyer_account_id, slot_id);


--
-- Name: buyer_payment_method_active; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX buyer_payment_method_active ON commerce.buyer_payment_method USING btree (route, buyer_account_id, provider_namespace, livemode, method_id) WHERE (state <> 'removed'::text);


--
-- Name: buyer_payment_setup_one_pending; Type: INDEX; Schema: commerce; Owner: -
--

CREATE UNIQUE INDEX buyer_payment_setup_one_pending ON commerce.buyer_payment_setup USING btree (route, buyer_account_id, provider_namespace, livemode) WHERE (state = 'pending'::text);


--
-- Name: checkout_work_active_session; Type: INDEX; Schema: commerce; Owner: -
--

CREATE UNIQUE INDEX checkout_work_active_session ON commerce.checkout_work USING btree (session_lane) WHERE ((session_lane IS NOT NULL) AND (next_run IS NOT NULL));


--
-- Name: checkout_work_due; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX checkout_work_due ON commerce.checkout_work USING btree (next_run, ordinal) WHERE (next_run IS NOT NULL);


--
-- Name: checkout_work_failures; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX checkout_work_failures ON commerce.checkout_work USING btree (finished_at, ordinal) WHERE (failure IS NOT NULL);


--
-- Name: checkout_work_order; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX checkout_work_order ON commerce.checkout_work USING btree (route, order_id, ordinal) WHERE (order_id IS NOT NULL);


--
-- Name: checkout_work_waiting; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX checkout_work_waiting ON commerce.checkout_work USING btree (session_lane, ordinal) WHERE ((session_lane IS NOT NULL) AND (next_run IS NULL));


--
-- Name: creator_sale_admission_recovery_due; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX creator_sale_admission_recovery_due ON commerce.creator_sale_admission_recovery USING btree (partition_no, retry_at, "position", event_seq);


--
-- Name: creator_sale_receipt_event; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX creator_sale_receipt_event ON commerce.creator_sale_receipt USING btree (partition_no, event_id);


--
-- Name: creator_sale_receipt_order; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX creator_sale_receipt_order ON commerce.creator_sale_receipt USING btree (route, order_id, "position", event_seq);


--
-- Name: creator_sale_work_pending; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX creator_sale_work_pending ON commerce.creator_sale_work USING btree (route, next_run, order_id) WHERE (state = 'pending'::text);


--
-- Name: creator_sales_sweep_due; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX creator_sales_sweep_due ON commerce.creator_sales_sweep USING btree (next_run, partition_no);


--
-- Name: entitlement_account_page; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX entitlement_account_page ON commerce.entitlement USING btree (route, account_id, entitlement_id);


--
-- Name: entitlement_benefit_active; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX entitlement_benefit_active ON commerce.entitlement USING btree (route, account_id, ((content_edition -> 'benefit'::text)), entitlement_id) WHERE ((content_edition IS NOT NULL) AND (revoked_at IS NULL) AND (revoke_reason IS NULL));


--
-- Name: entitlement_edition_buyer_lookup; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX entitlement_edition_buyer_lookup ON commerce.entitlement USING btree (route, account_id, (((content_edition -> 'benefit'::text) ->> 'kind'::text)), (((content_edition -> 'benefit'::text) ->> 'resourceType'::text)), (((content_edition -> 'benefit'::text) ->> 'action'::text)), ((((content_edition -> 'benefit'::text) -> 'resource'::text) ->> 'route'::text)), ((((content_edition -> 'benefit'::text) -> 'resource'::text) ->> 'id'::text)), ((((content_edition -> 'benefit'::text) -> 'version'::text) ->> 'revisionId'::text)), ((((content_edition -> 'benefit'::text) -> 'version'::text) ->> 'sha256'::text)), entitlement_id) WHERE ((content_edition IS NOT NULL) AND (revoked_at IS NULL) AND (revoke_reason IS NULL));


--
-- Name: entitlement_post_active; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX entitlement_post_active ON commerce.entitlement USING btree (route, account_id, ((content_post -> 'benefit'::text)), entitlement_id) WHERE ((content_post IS NOT NULL) AND (revoked_at IS NULL) AND (revoke_reason IS NULL));


--
-- Name: entitlement_work_buyout_active; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX entitlement_work_buyout_active ON commerce.entitlement USING btree (route, account_id, target_subject_id, ((work_buyout ->> 'programmeId'::text)), entitlement_id) WHERE ((work_buyout IS NOT NULL) AND (revoked_at IS NULL) AND (revoke_reason IS NULL));


--
-- Name: erasure_progress_due; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX erasure_progress_due ON commerce.erasure_progress USING btree (next_run, route, account_id) WHERE (next_run IS NOT NULL);


--
-- Name: erasure_role_restricted; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX erasure_role_restricted ON commerce.erasure_role USING btree (account_id, partition_no) WHERE (source <> 'prepaid_author_support'::text);


--
-- Name: money_observation_buyer; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX money_observation_buyer ON commerce.money_observation USING btree (route, buyer_account_id, order_id, provider_object_id, context, provider_api_version, economics_hash);


--
-- Name: money_observation_object; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX money_observation_object ON commerce.money_observation USING btree (route, order_id, provider_object_id, context, recorded_at DESC, provider_api_version DESC, economics_hash DESC) WHERE (money_unit IS NOT NULL);


--
-- Name: offer_creator_page; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX offer_creator_page ON commerce.offer USING btree (route, creator_account_id, offer_id);


--
-- Name: offer_discovery_source; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX offer_discovery_source ON commerce.offer USING btree (((route >> 4)), offer_id);


--
-- Name: offer_erasure_owner; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX offer_erasure_owner ON commerce.offer USING btree (route, creator_account_id, offer_id);


--
-- Name: order_transaction_order; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX order_transaction_order ON commerce.order_transaction USING btree (route, order_id);


--
-- Name: payout_statement_creator_page; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX payout_statement_creator_page ON commerce.payout_statement USING btree (route, creator_account_id, statement_id);


--
-- Name: purchase_order_benefit_unresolved; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX purchase_order_benefit_unresolved ON commerce.purchase_order USING btree (route, buyer_account_id, ((content_edition -> 'benefit'::text)), order_id) WHERE ((content_edition IS NOT NULL) AND (acquisition_release IS NULL));


--
-- Name: purchase_order_buyer_page; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX purchase_order_buyer_page ON commerce.purchase_order USING btree (route, buyer_account_id, order_id);


--
-- Name: purchase_order_checkout_session; Type: INDEX; Schema: commerce; Owner: -
--

CREATE UNIQUE INDEX purchase_order_checkout_session ON commerce.purchase_order USING btree (route, checkout_session_id) WHERE (checkout_session_id IS NOT NULL);


--
-- Name: purchase_order_erasure_buyer; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX purchase_order_erasure_buyer ON commerce.purchase_order USING btree (route, buyer_account_id, order_id);


--
-- Name: purchase_order_post_unresolved; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX purchase_order_post_unresolved ON commerce.purchase_order USING btree (route, buyer_account_id, ((content_post -> 'benefit'::text)), order_id) WHERE ((content_post IS NOT NULL) AND (acquisition_release IS NULL));


--
-- Name: purchase_order_retained_buyer_page; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX purchase_order_retained_buyer_page ON commerce.purchase_order_retained USING btree (route, buyer_account_id, order_id);


--
-- Name: purchase_order_retention_policy_buyer; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX purchase_order_retention_policy_buyer ON commerce.purchase_order_retention_policy USING btree (route, buyer_account_id, order_id);


--
-- Name: purchase_order_work_buyout_unresolved; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX purchase_order_work_buyout_unresolved ON commerce.purchase_order USING btree (route, buyer_account_id, target_subject_id, ((work_buyout ->> 'programmeId'::text)), order_id) WHERE ((work_buyout IS NOT NULL) AND (acquisition_release IS NULL));


--
-- Name: royalty_line_erasure_creator; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX royalty_line_erasure_creator ON commerce.royalty_line USING btree (route, creator_account_id, balance_transaction_id);


--
-- Name: royalty_line_statement_page; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX royalty_line_statement_page ON commerce.royalty_line USING btree (route, statement_id, balance_transaction_id);


--
-- Name: subject_offer_original; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX subject_offer_original ON commerce.subject_offer_reference USING btree (route, subject_id, original_subject_id, offer_id);


--
-- Name: subject_offer_work_due; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX subject_offer_work_due ON commerce.subject_offer_work USING btree (next_run, partition_no, source_id, identity_epoch);


--
-- Name: test_asset_current; Type: INDEX; Schema: commerce; Owner: -
--

CREATE UNIQUE INDEX test_asset_current ON commerce.test_asset_order USING btree (book_id, buyer_id, offer_id) WHERE (refunded < gross);


--
-- Name: test_asset_order_support; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX test_asset_order_support ON commerce.test_asset_order USING btree (book_id, ((support ->> 'status'::text)), order_id) WHERE (support IS NOT NULL);


--
-- Name: test_asset_purchases; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX test_asset_purchases ON commerce.test_asset_order USING btree (book_id, buyer_id, order_id);


--
-- Name: test_asset_sales; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX test_asset_sales ON commerce.test_asset_order USING btree (book_id, seller_id, order_id);


--
-- Name: test_asset_submission_creators; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX test_asset_submission_creators ON commerce.test_asset_submission USING gin (creators);


--
-- Name: test_asset_submission_owner; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX test_asset_submission_owner ON commerce.test_asset_submission USING btree (book_id, owner_id);


--
-- Name: test_asset_submission_queue; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX test_asset_submission_queue ON commerce.test_asset_submission USING btree (book_id, review_queue, submission_id) WHERE (NOT withdrawn);


--
-- Name: test_asset_submission_revision; Type: INDEX; Schema: commerce; Owner: -
--

CREATE UNIQUE INDEX test_asset_submission_revision ON commerce.test_asset_submission USING btree (book_id, replaces_id) WHERE ((replaces_id IS NOT NULL) AND (NOT withdrawn));


--
-- Name: test_subscription_active; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX test_subscription_active ON commerce.test_subscription USING btree (book_id, product, buyer_id, ends_at);


--
-- Name: test_subscription_claims; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX test_subscription_claims ON commerce.test_subscription_claim USING btree (book_id, product, subscription_id);


--
-- Name: test_subscription_due; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX test_subscription_due ON commerce.test_subscription USING btree (book_id, product, ends_at, subscription_id) WHERE (renewal_consent AND (cancelled_at IS NULL));


--
-- Name: test_subscription_history; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX test_subscription_history ON commerce.test_subscription USING btree (book_id, product, buyer_id, subscription_id);


--
-- Name: work_upgrade_credit_erasure_buyer; Type: INDEX; Schema: commerce; Owner: -
--

CREATE INDEX work_upgrade_credit_erasure_buyer ON commerce.work_upgrade_credit USING btree (route, buyer_account_id);


--
-- Name: work_upgrade_credit_live_chapter; Type: INDEX; Schema: commerce; Owner: -
--

CREATE UNIQUE INDEX work_upgrade_credit_live_chapter ON commerce.work_upgrade_credit USING btree (route, buyer_account_id, work_id, chapter_id) WHERE (state <> 'released'::text);


--
-- Name: work_upgrade_credit_live_source; Type: INDEX; Schema: commerce; Owner: -
--

CREATE UNIQUE INDEX work_upgrade_credit_live_source ON commerce.work_upgrade_credit USING btree (route, source_order_id) WHERE (state <> 'released'::text);


--
-- Name: work_upgrade_credit_one_quote; Type: INDEX; Schema: commerce; Owner: -
--

CREATE UNIQUE INDEX work_upgrade_credit_one_quote ON commerce.work_upgrade_credit USING btree (route, order_id) WHERE (ordinal = 1);


--
-- Name: checkout_creation_attempt checkout_creation_attempt_guard; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER checkout_creation_attempt_guard BEFORE UPDATE ON commerce.checkout_creation_attempt FOR EACH ROW EXECUTE FUNCTION commerce.guard_creation_attempt();


--
-- Name: checkout_creation_attempt checkout_creation_attempt_money_guard; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER checkout_creation_attempt_money_guard BEFORE UPDATE ON commerce.checkout_creation_attempt FOR EACH ROW EXECUTE FUNCTION commerce.guard_captured_money();


--
-- Name: entitlement entitlement_content_edition_guard; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER entitlement_content_edition_guard BEFORE UPDATE ON commerce.entitlement FOR EACH ROW EXECUTE FUNCTION commerce.guard_content_edition();


--
-- Name: entitlement entitlement_content_post_guard; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER entitlement_content_post_guard BEFORE UPDATE ON commerce.entitlement FOR EACH ROW EXECUTE FUNCTION commerce.guard_content_post();


--
-- Name: entitlement entitlement_guard; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER entitlement_guard BEFORE UPDATE ON commerce.entitlement FOR EACH ROW EXECUTE FUNCTION commerce.guard_entitlement();


--
-- Name: entitlement entitlement_work_buyout_guard; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER entitlement_work_buyout_guard BEFORE UPDATE ON commerce.entitlement FOR EACH ROW EXECUTE FUNCTION commerce.guard_work_buyout();


--
-- Name: prepaid_author_support erasure_capture_prepaid_author_support; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER erasure_capture_prepaid_author_support AFTER INSERT OR DELETE ON commerce.prepaid_author_support FOR EACH ROW EXECUTE FUNCTION commerce.capture_erasure_roles();


--
-- Name: purchase_order erasure_capture_purchase_order; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER erasure_capture_purchase_order AFTER INSERT ON commerce.purchase_order FOR EACH ROW EXECUTE FUNCTION commerce.capture_erasure_roles();


--
-- Name: test_asset_command erasure_capture_test_asset_command; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER erasure_capture_test_asset_command AFTER INSERT OR UPDATE OF actor_id, book_id, command_key ON commerce.test_asset_command FOR EACH ROW EXECUTE FUNCTION commerce.capture_erasure_roles();


--
-- Name: test_asset_order erasure_capture_test_asset_order; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER erasure_capture_test_asset_order AFTER INSERT OR UPDATE OF buyer_id, seller_id, capture, book_id, order_id ON commerce.test_asset_order FOR EACH ROW EXECUTE FUNCTION commerce.capture_erasure_roles();


--
-- Name: test_asset_submission erasure_capture_test_asset_submission; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER erasure_capture_test_asset_submission AFTER INSERT OR UPDATE OF owner_id, creators, book_id, submission_id ON commerce.test_asset_submission FOR EACH ROW EXECUTE FUNCTION commerce.capture_erasure_roles();


--
-- Name: test_book_command erasure_capture_test_book_command; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER erasure_capture_test_book_command AFTER INSERT OR UPDATE OF account_id, book_id, operation ON commerce.test_book_command FOR EACH ROW EXECUTE FUNCTION commerce.capture_erasure_roles();


--
-- Name: test_book_entry erasure_capture_test_book_entry; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER erasure_capture_test_book_entry AFTER INSERT OR UPDATE OF reader_id, book_id, giveaway_id ON commerce.test_book_entry FOR EACH ROW EXECUTE FUNCTION commerce.capture_erasure_roles();


--
-- Name: test_subscription erasure_capture_test_subscription; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER erasure_capture_test_subscription AFTER INSERT OR UPDATE OF buyer_id, terms, book_id, product, subscription_id ON commerce.test_subscription FOR EACH ROW EXECUTE FUNCTION commerce.capture_erasure_roles();


--
-- Name: test_subscription_claim erasure_capture_test_subscription_claim; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER erasure_capture_test_subscription_claim AFTER INSERT OR UPDATE OF buyer_id, book_id, product, target ON commerce.test_subscription_claim FOR EACH ROW EXECUTE FUNCTION commerce.capture_erasure_roles();


--
-- Name: work_subscription_renewal_state erasure_capture_work_subscription_renewal_state; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER erasure_capture_work_subscription_renewal_state AFTER INSERT ON commerce.work_subscription_renewal_state FOR EACH ROW EXECUTE FUNCTION commerce.capture_erasure_roles();


--
-- Name: erasure_role erasure_role_guard; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER erasure_role_guard BEFORE INSERT ON commerce.erasure_role FOR EACH ROW EXECUTE FUNCTION core.history_guard_locator();


--
-- Name: erasure_role erasure_role_preserve; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER erasure_role_preserve BEFORE DELETE OR UPDATE ON commerce.erasure_role FOR EACH ROW EXECUTE FUNCTION commerce.preserve_erasure_role();


--
-- Name: creator_sale_receipt live_copy_receipt_commit; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE CONSTRAINT TRIGGER live_copy_receipt_commit AFTER INSERT ON commerce.creator_sale_receipt DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION commerce.live_copy_intent_commit();


--
-- Name: creator_sale_receipt live_copy_receipt_identity; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER live_copy_receipt_identity BEFORE UPDATE ON commerce.creator_sale_receipt FOR EACH ROW EXECUTE FUNCTION commerce.preserve_live_copy_intent();


--
-- Name: creator_sale live_copy_sale_guard; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER live_copy_sale_guard BEFORE INSERT OR UPDATE ON commerce.creator_sale FOR EACH ROW EXECUTE FUNCTION commerce.guard_live_copy_sale();


--
-- Name: creator_sale_work live_copy_work_commit; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE CONSTRAINT TRIGGER live_copy_work_commit AFTER INSERT ON commerce.creator_sale_work DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION commerce.live_copy_intent_commit();


--
-- Name: creator_sale_work live_copy_work_identity; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER live_copy_work_identity BEFORE UPDATE ON commerce.creator_sale_work FOR EACH ROW EXECUTE FUNCTION commerce.preserve_live_copy_intent();


--
-- Name: money_observation money_observation_guard; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER money_observation_guard BEFORE UPDATE ON commerce.money_observation FOR EACH ROW EXECUTE FUNCTION commerce.guard_transaction();


--
-- Name: offer offer_content_edition_guard; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER offer_content_edition_guard BEFORE UPDATE ON commerce.offer FOR EACH ROW EXECUTE FUNCTION commerce.guard_content_edition();


--
-- Name: offer offer_content_post_guard; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER offer_content_post_guard BEFORE UPDATE ON commerce.offer FOR EACH ROW EXECUTE FUNCTION commerce.guard_content_post();


--
-- Name: offer offer_money_guard; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER offer_money_guard BEFORE UPDATE ON commerce.offer FOR EACH ROW EXECUTE FUNCTION commerce.guard_captured_money();


--
-- Name: offer offer_target_guard; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER offer_target_guard BEFORE UPDATE ON commerce.offer FOR EACH ROW EXECUTE FUNCTION commerce.guard_offer_target();


--
-- Name: offer offer_work_buyout_guard; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER offer_work_buyout_guard BEFORE UPDATE ON commerce.offer FOR EACH ROW EXECUTE FUNCTION commerce.guard_work_buyout();


--
-- Name: purchase_order order_content_post_guard; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER order_content_post_guard BEFORE UPDATE ON commerce.purchase_order FOR EACH ROW EXECUTE FUNCTION commerce.guard_content_post();


--
-- Name: purchase_order order_first_paid_guard; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER order_first_paid_guard BEFORE INSERT OR UPDATE OF first_paid_at, first_paid_transaction_id ON commerce.purchase_order FOR EACH ROW EXECUTE FUNCTION commerce.guard_order_first_paid();


--
-- Name: order_transaction order_transaction_guard; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER order_transaction_guard BEFORE DELETE OR UPDATE ON commerce.order_transaction FOR EACH ROW EXECUTE FUNCTION commerce.guard_transaction();


--
-- Name: purchase_order order_work_buyout_guard; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER order_work_buyout_guard BEFORE UPDATE ON commerce.purchase_order FOR EACH ROW EXECUTE FUNCTION commerce.guard_work_buyout();


--
-- Name: purchase_order order_work_credit_funded_guard; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER order_work_credit_funded_guard BEFORE INSERT OR UPDATE OF work_credit_funded_binding ON commerce.purchase_order FOR EACH ROW EXECUTE FUNCTION commerce.guard_work_credit_funded();


--
-- Name: payout_statement payout_statement_guard; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER payout_statement_guard BEFORE UPDATE ON commerce.payout_statement FOR EACH ROW EXECUTE FUNCTION commerce.guard_payout_statement();


--
-- Name: prepaid_author_support prepaid_author_support_guard; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER prepaid_author_support_guard BEFORE UPDATE ON commerce.prepaid_author_support FOR EACH ROW EXECUTE FUNCTION commerce.guard_prepaid_author_support();


--
-- Name: purchase_order purchase_order_content_edition_guard; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER purchase_order_content_edition_guard BEFORE UPDATE ON commerce.purchase_order FOR EACH ROW EXECUTE FUNCTION commerce.guard_content_edition();


--
-- Name: purchase_order purchase_order_guard; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER purchase_order_guard BEFORE UPDATE ON commerce.purchase_order FOR EACH ROW EXECUTE FUNCTION commerce.guard_order();


--
-- Name: purchase_order purchase_order_money_guard; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER purchase_order_money_guard BEFORE UPDATE ON commerce.purchase_order FOR EACH ROW EXECUTE FUNCTION commerce.guard_captured_money();


--
-- Name: purchase_order purchase_order_tax_guard; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER purchase_order_tax_guard BEFORE UPDATE ON commerce.purchase_order FOR EACH ROW EXECUTE FUNCTION commerce.guard_order_tax();


--
-- Name: royalty_line royalty_line_guard; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER royalty_line_guard BEFORE DELETE OR UPDATE ON commerce.royalty_line FOR EACH ROW EXECUTE FUNCTION commerce.guard_transaction();


--
-- Name: work_programme_assignment work_programme_assignment_guard; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER work_programme_assignment_guard BEFORE INSERT OR DELETE OR UPDATE ON commerce.work_programme_assignment FOR EACH ROW EXECUTE FUNCTION commerce.guard_work_programme_assignment();


--
-- Name: work_programme_assignment work_programme_assignment_publisher; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER work_programme_assignment_publisher BEFORE INSERT OR UPDATE ON commerce.work_programme_assignment FOR EACH ROW EXECUTE FUNCTION commerce.require_work_programme_publisher_authority();


--
-- Name: work_programme_publisher_authority work_programme_publisher_authority_guard; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER work_programme_publisher_authority_guard BEFORE INSERT OR DELETE OR UPDATE ON commerce.work_programme_publisher_authority FOR EACH ROW EXECUTE FUNCTION commerce.guard_work_programme_publisher_authority();


--
-- Name: work_subscription_renewal_attempt work_subscription_renewal_attempt_guard; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER work_subscription_renewal_attempt_guard BEFORE UPDATE ON commerce.work_subscription_renewal_attempt FOR EACH ROW EXECUTE FUNCTION commerce.guard_work_subscription_renewal_attempt();


--
-- Name: work_subscription_renewal_state work_subscription_renewal_state_guard; Type: TRIGGER; Schema: commerce; Owner: -
--

CREATE TRIGGER work_subscription_renewal_state_guard BEFORE UPDATE ON commerce.work_subscription_renewal_state FOR EACH ROW EXECUTE FUNCTION commerce.guard_work_subscription_renewal_state();


--
-- Name: buyer_payment_method buyer_payment_method_profile; Type: FK CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.buyer_payment_method
    ADD CONSTRAINT buyer_payment_method_profile FOREIGN KEY (route, buyer_account_id, provider_namespace, livemode, profile_revision) REFERENCES commerce.buyer_payment_profile(route, buyer_account_id, provider_namespace, livemode, profile_revision);


--
-- Name: buyer_payment_method buyer_payment_method_setup; Type: FK CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.buyer_payment_method
    ADD CONSTRAINT buyer_payment_method_setup FOREIGN KEY (route, buyer_account_id, provider_namespace, livemode, setup_id) REFERENCES commerce.buyer_payment_setup(route, buyer_account_id, provider_namespace, livemode, setup_id);


--
-- Name: buyer_payment_setup buyer_payment_setup_profile; Type: FK CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.buyer_payment_setup
    ADD CONSTRAINT buyer_payment_setup_profile FOREIGN KEY (route, buyer_account_id, provider_namespace, livemode, profile_revision) REFERENCES commerce.buyer_payment_profile(route, buyer_account_id, provider_namespace, livemode, profile_revision);


--
-- Name: prepaid_author_support prepaid_author_support_route_order_id_fkey; Type: FK CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.prepaid_author_support
    ADD CONSTRAINT prepaid_author_support_route_order_id_fkey FOREIGN KEY (route, order_id) REFERENCES commerce.purchase_order(route, order_id) ON DELETE CASCADE;


--
-- Name: purchase_order_retained purchase_order_retained_route_order_id_fkey; Type: FK CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.purchase_order_retained
    ADD CONSTRAINT purchase_order_retained_route_order_id_fkey FOREIGN KEY (route, order_id) REFERENCES commerce.purchase_order(route, order_id) ON DELETE CASCADE;


--
-- Name: purchase_order_retention_policy purchase_order_retention_policy_route_order_id_fkey; Type: FK CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.purchase_order_retention_policy
    ADD CONSTRAINT purchase_order_retention_policy_route_order_id_fkey FOREIGN KEY (route, order_id) REFERENCES commerce.purchase_order(route, order_id) ON DELETE CASCADE;


--
-- Name: test_asset_upload test_asset_upload_book_id_submission_id_fkey; Type: FK CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.test_asset_upload
    ADD CONSTRAINT test_asset_upload_book_id_submission_id_fkey FOREIGN KEY (book_id, submission_id) REFERENCES commerce.test_asset_submission(book_id, submission_id);


--
-- Name: test_book_entry test_book_entry_book_id_giveaway_id_fkey; Type: FK CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.test_book_entry
    ADD CONSTRAINT test_book_entry_book_id_giveaway_id_fkey FOREIGN KEY (book_id, giveaway_id) REFERENCES commerce.test_book_giveaway(book_id, giveaway_id);


--
-- Name: test_subscription_claim test_subscription_claim_book_id_product_period_id_fkey; Type: FK CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.test_subscription_claim
    ADD CONSTRAINT test_subscription_claim_book_id_product_period_id_fkey FOREIGN KEY (book_id, product, period_id) REFERENCES commerce.test_subscription_period(book_id, product, period_id);


--
-- Name: test_subscription_claim test_subscription_claim_book_id_product_subscription_id_fkey; Type: FK CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.test_subscription_claim
    ADD CONSTRAINT test_subscription_claim_book_id_product_subscription_id_fkey FOREIGN KEY (book_id, product, subscription_id) REFERENCES commerce.test_subscription(book_id, product, subscription_id);


--
-- Name: test_subscription_period test_subscription_period_book_id_product_subscription_id_fkey; Type: FK CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.test_subscription_period
    ADD CONSTRAINT test_subscription_period_book_id_product_subscription_id_fkey FOREIGN KEY (book_id, product, subscription_id) REFERENCES commerce.test_subscription(book_id, product, subscription_id);


--
-- Name: work_programme_assignment work_programme_assignment_publisher_binding; Type: FK CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.work_programme_assignment
    ADD CONSTRAINT work_programme_assignment_publisher_binding FOREIGN KEY (route, publisher_authority_id, work_id, programme_id, catalogue_id, publication_revision_id, occurrence_id, body_language, target_post_id, target_revision_id, target_sha256) REFERENCES commerce.work_programme_publisher_authority(route, authority_id, work_id, programme_id, catalogue_id, publication_revision_id, occurrence_id, body_language, target_post_id, target_revision_id, target_sha256);


--
-- Name: work_subscription_renewal_attempt work_subscription_renewal_attempt_route_subscription_id_fkey; Type: FK CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.work_subscription_renewal_attempt
    ADD CONSTRAINT work_subscription_renewal_attempt_route_subscription_id_fkey FOREIGN KEY (route, subscription_id) REFERENCES commerce.work_subscription_renewal_state(route, subscription_id) ON DELETE CASCADE;


--
-- Name: work_subscription_renewal_state work_subscription_renewal_state_pending; Type: FK CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.work_subscription_renewal_state
    ADD CONSTRAINT work_subscription_renewal_state_pending FOREIGN KEY (route, subscription_id, pending_starts_at) REFERENCES commerce.work_subscription_renewal_attempt(route, subscription_id, starts_at);


--
-- Name: work_upgrade_credit work_upgrade_credit_order_fkey; Type: FK CONSTRAINT; Schema: commerce; Owner: -
--

ALTER TABLE ONLY commerce.work_upgrade_credit
    ADD CONSTRAINT work_upgrade_credit_order_fkey FOREIGN KEY (route, order_id) REFERENCES commerce.purchase_order(route, order_id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--


