-- migrate:up
-- Queue only EOF observations, including those that still await adoption.
ALTER TABLE search.public_filter_observation
  ADD COLUMN literal_prefix text COLLATE "C",
  ADD COLUMN pending_request text COLLATE "C",
  ADD COLUMN pending_page text COLLATE "C",
  ADD CONSTRAINT public_filter_observation_pending_page_check CHECK (
    (pending_request IS NULL AND pending_page IS NULL) OR
    (((literal_prefix IS NOT NULL AND partition_no=0 AND prepared_build IS NOT NULL AND
     prepared_generation IS NOT NULL AND prepared_generation=1) OR
      (literal_prefix IS NULL AND prepared_build IS NULL AND prepared_generation IS NULL)) AND
     pending_request IS NOT NULL AND pending_request ~ '^[0-9a-f]{64}$' AND
     pending_page IS NOT NULL AND octet_length(pending_page)<=262144)
  );
-- A private unfinished page expires and drains with its original observation.
CREATE INDEX public_filter_observation_pending_request ON search.public_filter_observation
  (pending_request,expires_at DESC,observation) WHERE state='open' AND pending_request IS NOT NULL;
CREATE INDEX public_filter_observation_literal_due ON search.public_filter_observation USING btree (literal_prefix, GREATEST(expires_at, window_retry_after), observation) WHERE (literal_prefix IS NOT NULL);

-- Keep the observation, frontier and scored witnesses on the existing
-- retirement path. Negative scores give both keyset components ascending order.
ALTER TABLE search.public_filter_prepared
  ADD COLUMN literal_rank boolean DEFAULT false NOT NULL,
  DROP CONSTRAINT public_filter_prepared_raw_count_check,
  ADD CONSTRAINT public_filter_prepared_raw_count_check CHECK (((raw_count >= 0) AND ((population_job IS NOT NULL) OR literal_rank OR (raw_count <= 1000)))),
  ADD CONSTRAINT public_filter_prepared_literal_check CHECK (((NOT literal_rank) OR ((population_job IS NULL) AND (raw_count = output_count) AND (partition_no = 0) AND (generation = (1)::numeric) AND ((state = 'erasing'::text) OR ((source_cursor IS NOT NULL) AND (segment_state = ANY (ARRAY['building'::text, 'complete'::text])))))));

ALTER TABLE search.public_filter_preparation_segment
  ADD COLUMN literal_subject uuid,
  ADD COLUMN literal_score_key double precision,
  ADD CONSTRAINT public_filter_preparation_segment_literal_check CHECK ((((literal_subject IS NULL) AND (literal_score_key IS NULL)) OR ((literal_subject IS NOT NULL) AND (literal_score_key IS NOT NULL) AND (literal_score_key > '-Infinity'::double precision) AND (literal_score_key < (0)::double precision) AND (output_ordinal IS NOT NULL) AND (output_ordinal = raw_ordinal))));

CREATE INDEX public_filter_preparation_segment_literal_order ON search.public_filter_preparation_segment USING btree (partition_no, registration, build, generation, literal_score_key, literal_subject) WHERE (literal_subject IS NOT NULL);
CREATE UNIQUE INDEX public_filter_preparation_segment_literal_subject ON search.public_filter_preparation_segment USING btree (partition_no, registration, build, generation, literal_subject) WHERE (literal_subject IS NOT NULL);

CREATE FUNCTION search.admit_literal_step(target text, expected text, proof jsonb) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
BEGIN
  -- VOLATILE and READ COMMITTED give the gate read its own snapshot after
  -- acquiring the same admission lock as the other retained copies.
  IF current_setting('transaction_isolation') <> 'read committed' THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock_shared(hashtextextended(target,741));
  PERFORM FROM search.public_filter_target t
    JOIN search.public_filter_registration r USING (partition_no,physical_target)
    JOIN semantic.public_filter_bootstrap b
      ON (b.partition_no,b.bootstrap)=(r.partition_no,(proof->>'bootstrap')::uuid)
    JOIN search.public_filter_observation o ON (o.partition_no,o.registration)=(r.partition_no,r.id)
    JOIN search.public_filter_pit l ON (l.partition_no,l.observation)=(o.partition_no,o.observation)
    WHERE (t.partition_no,t.physical_target,t.incarnation)=(0,target,expected)
      AND NOT EXISTS (SELECT FROM search.identity_writer_gate g
        WHERE g.partition_no=0 AND g.physical_target=target AND g.publication_fence IS NOT NULL)
      AND r.id=proof->>'registration' AND r.state='active' AND r.consumer=proof->>'consumer'
      AND r.consumer_bootstrap='0:'||b.bootstrap::text AND r.consumer_work=proof->>'work'
      AND b.snapshot_kind='prepared' AND b.publication_job IS NULL AND b.state='begun' AND b.queried IS NULL
      AND b.consumer=proof->>'source' AND proof ? 'publication'
      AND b.coverage_publication IS NOT DISTINCT FROM (proof->>'publication')::uuid
      AND (b.coverage_publication IS NOT NULL OR (
        b.publication_observation IS NULL AND b.publication_execution IS NULL
        AND b.account_after=4096 AND b.coverage_after=4096 AND b.coverage_sealed
        AND b.coverage_generation IS NOT NULL AND b.coverage_root IS NOT NULL))
      AND o.observation=proof->>'observation' AND o.state='open' AND o.queried=proof->>'queried'
      AND o.covered=proof->>'covered' AND o.prepared_build IS NULL AND o.stock_rank_execution IS NULL
      AND o.expires_at>floor(extract(epoch FROM clock_timestamp())*1000)::bigint
      AND l.id=proof->>'pit' AND l.state='owned'
    FOR SHARE OF t,r,b,l FOR UPDATE OF o;
  RETURN FOUND;
END
$$;

CREATE OR REPLACE FUNCTION search.require_generation_population_batch() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF EXISTS (
    SELECT FROM (
      SELECT partition_no,registration,build,generation,count(*) AS n,
             count(literal_subject) AS ranked,min(raw_ordinal) AS lo,max(raw_ordinal) AS hi
      FROM appended WHERE raw_ordinal>=1000 OR output_ordinal>=1000 OR literal_subject IS NOT NULL
      GROUP BY partition_no,registration,build,generation
    ) a
    WHERE NOT EXISTS (SELECT FROM search.public_filter_prepared p
      WHERE (p.partition_no,p.registration,p.build,p.generation)=(a.partition_no,a.registration,a.build,a.generation)
        AND p.state='active' AND p.segment_state='building'
        AND ((p.population_job IS NOT NULL AND NOT p.raw_exhausted AND a.ranked=0)
          OR (p.literal_rank AND TG_OP='INSERT' AND a.ranked=a.n AND a.n<=100
            AND a.lo=p.raw_count-a.n AND a.hi=p.raw_count-1))
      FOR SHARE OF p)
  ) THEN
    RAISE EXCEPTION 'Prepared segment exceeds its enrolled build' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END
$$;

CREATE OR REPLACE FUNCTION search.invalidate_population_verification() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  UPDATE search.public_filter_prepared p
     SET verified_raw=0,verified_output=0,population_verified=false,segment_state='building'
    FROM (SELECT partition_no,registration,build,generation,min(raw_ordinal) AS changed
            FROM original_segments GROUP BY partition_no,registration,build,generation) s
   WHERE (p.partition_no,p.registration,p.build,p.generation)=(s.partition_no,s.registration,s.build,s.generation)
     AND p.population_job IS NOT NULL AND p.raw_exhausted AND p.state='active'
     AND p.segment_state IN ('building','complete') AND p.verified_raw>s.changed;
  -- A scored seal relies on immutable contiguous appends. Losing even
  -- one row permanently retires the order, including during abort.
  UPDATE search.public_filter_prepared p SET state='erasing',segment_state='erasing'
    FROM (SELECT DISTINCT partition_no,registration,build,generation
            FROM original_segments WHERE literal_subject IS NOT NULL) s
   WHERE (p.partition_no,p.registration,p.build,p.generation)=(s.partition_no,s.registration,s.build,s.generation)
     AND p.literal_rank AND p.state='active';
  RETURN NULL;
END
$$;

-- migrate:down
-- Retire scored observations and drain their witnesses before removing the order.
DO $$
BEGIN
  IF EXISTS (SELECT FROM search.public_filter_prepared WHERE literal_rank
      AND (state<>'erasing' OR source_cursor IS NOT NULL OR raw_count<>0))
    OR EXISTS (SELECT FROM search.public_filter_preparation_segment WHERE literal_subject IS NOT NULL)
  THEN RAISE EXCEPTION 'Literal preparation is still retained'; END IF;
END $$;

CREATE OR REPLACE FUNCTION search.invalidate_population_verification() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  UPDATE search.public_filter_prepared p
     SET verified_raw=0,verified_output=0,population_verified=false,segment_state='building'
    FROM (SELECT partition_no,registration,build,generation,min(raw_ordinal) AS changed
            FROM original_segments GROUP BY partition_no,registration,build,generation) s
   WHERE (p.partition_no,p.registration,p.build,p.generation)=(s.partition_no,s.registration,s.build,s.generation)
     AND p.population_job IS NOT NULL AND p.raw_exhausted AND p.state='active'
     AND p.segment_state IN ('building','complete') AND p.verified_raw>s.changed;
  RETURN NULL;
END
$$;

CREATE OR REPLACE FUNCTION search.require_generation_population_batch() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF EXISTS (
    SELECT FROM (SELECT DISTINCT partition_no,registration,build,generation FROM appended
                  WHERE raw_ordinal>=1000 OR output_ordinal>=1000) a
    WHERE NOT EXISTS (SELECT FROM search.public_filter_prepared p
      WHERE (p.partition_no,p.registration,p.build,p.generation)=(a.partition_no,a.registration,a.build,a.generation)
        AND p.population_job IS NOT NULL AND p.state='active' AND p.segment_state='building'
        AND NOT p.raw_exhausted FOR SHARE OF p)
  ) THEN
    RAISE EXCEPTION 'A wide prepared segment requires its original private generation build' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END
$$;

ALTER TABLE search.public_filter_observation DROP COLUMN pending_page, DROP COLUMN pending_request, DROP COLUMN literal_prefix;
DROP FUNCTION search.admit_literal_step(text,text,jsonb);
ALTER TABLE search.public_filter_preparation_segment DROP COLUMN literal_subject, DROP COLUMN literal_score_key;
ALTER TABLE search.public_filter_prepared DROP COLUMN literal_rank,
  ADD CONSTRAINT public_filter_prepared_raw_count_check CHECK (((raw_count >= 0) AND ((population_job IS NOT NULL) OR (raw_count <= 1000))));
