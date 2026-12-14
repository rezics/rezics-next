-- migrate:up

CREATE OR REPLACE FUNCTION semantic.public_filter_legacy_effective_homes(registration_id text, original uuid, point integer DEFAULT NULL::integer, home_limit integer DEFAULT 9) RETURNS SETOF search.public_filter_coverage_home
    LANGUAGE plpgsql STABLE ROWS 9
    SET enable_seqscan TO 'off'
    AS $$
DECLARE
  protocol smallint;
  origin record;
  h search.public_filter_coverage_home%ROWTYPE;
BEGIN
  IF home_limit IS NULL OR home_limit NOT BETWEEN 1 AND 9 OR point NOT BETWEEN 0 AND 4095 THEN
    RAISE EXCEPTION 'Invalid effective ACK home range' USING ERRCODE='22023';
  END IF;
  SELECT c.ack_protocol INTO protocol FROM search.public_filter_coverage_preparation c
    WHERE (c.partition_no,c.registration,c.bootstrap)=(0,registration_id,original);
  IF protocol=0 THEN
    IF point IS NULL THEN
      -- Select only the ordered keys from public_filter_coverage_behind.
      -- Asking for the full payload up front can instead walk all 4096
      -- primary keys and fetch every heap tuple on a settled registration.
      RETURN QUERY WITH wanted AS MATERIALIZED (
        SELECT raw.source_home FROM search.public_filter_coverage_home raw
        WHERE (raw.partition_no,raw.registration)=(0,registration_id) AND raw.behind
        ORDER BY raw.source_home LIMIT home_limit
      )
      SELECT receipt.* FROM wanted w
      CROSS JOIN LATERAL (
        SELECT raw.* FROM search.public_filter_coverage_home raw
        WHERE (raw.partition_no,raw.registration,raw.source_home)=(0,registration_id,w.source_home)
        OFFSET 0
      ) receipt
      ORDER BY w.source_home;
    ELSE
      RETURN QUERY SELECT raw.* FROM search.public_filter_coverage_home raw
        WHERE (raw.partition_no,raw.registration,raw.source_home)=(0,registration_id,point);
    END IF;
    RETURN;
  END IF;
  SELECT * INTO origin FROM semantic.public_filter_ack_origin(registration_id,original) WHERE protocol=1;
  IF NOT FOUND THEN
    h.partition_no := 0;
    h.registration := registration_id;
    h.source_home := point;
    h.behind := true;
    RETURN NEXT h;
    RETURN;
  END IF;

  FOR h IN
    (SELECT raw.* FROM search.public_filter_coverage_home raw WHERE point IS NULL
       AND (raw.partition_no,raw.registration)=(0,registration_id) AND raw.baseline_delta
       ORDER BY raw.source_home LIMIT home_limit)
    UNION ALL
    SELECT raw.* FROM search.public_filter_coverage_home raw WHERE point IS NOT NULL
      AND (raw.partition_no,raw.registration,raw.source_home)=(0,registration_id,point)
  LOOP
    -- The explicit ACK writer currently proves exactly the enrolled tuple. A
    -- newer raw position has no independent covering receipt on this protocol.
    SELECT b.bootstrap,b.source_position,b.native_enqueue_revision,b.native_revision,b.native_claim_revision,
        origin.observation,origin.execution,origin.settlement
      INTO h.acknowledged_baseline,h.acknowledged_position,h.acknowledged_native_enqueue,h.acknowledged_native_revision,
        h.acknowledged_native_claim_revision,h.acknowledged_observation,h.acknowledged_execution,h.acknowledged_settlement
      FROM search.public_filter_coverage_baseline b
      WHERE (b.partition_no,b.registration,b.bootstrap,b.source_home)=(0,registration_id,original,h.source_home)
        AND b.source_epoch=h.source_epoch AND h.baseline_bootstrap=original AND h.baseline_delta IS NOT NULL;
    h.behind := NOT FOUND OR h.relevant_position>h.acknowledged_position
      OR h.native_enqueue_revision>h.acknowledged_native_enqueue
      OR h.native_revision IS DISTINCT FROM h.acknowledged_native_revision
      OR h.native_claim_revision IS DISTINCT FROM h.acknowledged_native_claim_revision;
    IF point IS NOT NULL OR h.behind THEN RETURN NEXT h; END IF;
  END LOOP;
END $$;

-- migrate:down

CREATE OR REPLACE FUNCTION semantic.public_filter_legacy_effective_homes(registration_id text, original uuid, point integer DEFAULT NULL::integer, home_limit integer DEFAULT 9) RETURNS SETOF search.public_filter_coverage_home
    LANGUAGE plpgsql STABLE ROWS 9
    SET enable_seqscan TO 'off'
    AS $$
DECLARE
  protocol smallint;
  origin record;
  h search.public_filter_coverage_home%ROWTYPE;
BEGIN
  IF home_limit IS NULL OR home_limit NOT BETWEEN 1 AND 9 OR point NOT BETWEEN 0 AND 4095 THEN
    RAISE EXCEPTION 'Invalid effective ACK home range' USING ERRCODE='22023';
  END IF;
  SELECT c.ack_protocol INTO protocol FROM search.public_filter_coverage_preparation c
    WHERE (c.partition_no,c.registration,c.bootstrap)=(0,registration_id,original);
  IF protocol=0 THEN
    IF point IS NULL THEN
      RETURN QUERY SELECT raw.* FROM search.public_filter_coverage_home raw
        WHERE (raw.partition_no,raw.registration)=(0,registration_id) AND raw.behind
        ORDER BY raw.source_home LIMIT home_limit;
    ELSE
      RETURN QUERY SELECT raw.* FROM search.public_filter_coverage_home raw
        WHERE (raw.partition_no,raw.registration,raw.source_home)=(0,registration_id,point);
    END IF;
    RETURN;
  END IF;
  SELECT * INTO origin FROM semantic.public_filter_ack_origin(registration_id,original) WHERE protocol=1;
  IF NOT FOUND THEN
    h.partition_no := 0;
    h.registration := registration_id;
    h.source_home := point;
    h.behind := true;
    RETURN NEXT h;
    RETURN;
  END IF;

  FOR h IN
    (SELECT raw.* FROM search.public_filter_coverage_home raw WHERE point IS NULL
       AND (raw.partition_no,raw.registration)=(0,registration_id) AND raw.baseline_delta
       ORDER BY raw.source_home LIMIT home_limit)
    UNION ALL
    SELECT raw.* FROM search.public_filter_coverage_home raw WHERE point IS NOT NULL
      AND (raw.partition_no,raw.registration,raw.source_home)=(0,registration_id,point)
  LOOP
    -- The explicit ACK writer currently proves exactly the enrolled tuple. A
    -- newer raw position has no independent covering receipt on this protocol.
    SELECT b.bootstrap,b.source_position,b.native_enqueue_revision,b.native_revision,b.native_claim_revision,
        origin.observation,origin.execution,origin.settlement
      INTO h.acknowledged_baseline,h.acknowledged_position,h.acknowledged_native_enqueue,h.acknowledged_native_revision,
        h.acknowledged_native_claim_revision,h.acknowledged_observation,h.acknowledged_execution,h.acknowledged_settlement
      FROM search.public_filter_coverage_baseline b
      WHERE (b.partition_no,b.registration,b.bootstrap,b.source_home)=(0,registration_id,original,h.source_home)
        AND b.source_epoch=h.source_epoch AND h.baseline_bootstrap=original AND h.baseline_delta IS NOT NULL;
    h.behind := NOT FOUND OR h.relevant_position>h.acknowledged_position
      OR h.native_enqueue_revision>h.acknowledged_native_enqueue
      OR h.native_revision IS DISTINCT FROM h.acknowledged_native_revision
      OR h.native_claim_revision IS DISTINCT FROM h.acknowledged_native_claim_revision;
    IF point IS NOT NULL OR h.behind THEN RETURN NEXT h; END IF;
  END LOOP;
END $$;
