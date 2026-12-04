-- migrate:up
-- Seal the exact completed first dispatch without a separate page revision.
CREATE OR REPLACE FUNCTION search.guard_public_filter_coverage_page() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  completed_first boolean;
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.state<>'planned' OR NEW.revision<>1 OR NEW.rounds<>0 OR NEW.charged<>0
      OR NEW.tail IS NOT NULL OR NEW.tail_consumed IS NOT NULL OR NEW.pending IS NOT NULL THEN
      RAISE EXCEPTION 'Native page must begin with a closed plan' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP='DELETE' THEN
    PERFORM 1 FROM search.public_filter_observation WHERE (partition_no,observation)=(OLD.partition_no,OLD.observation)
      AND state IN ('closing','closed') FOR UPDATE;
    -- A failed reservation is retired only with its drained original observation.
    -- Never clear or refund it to make an uncertain execution appear completed.
    IF NOT FOUND OR (OLD.pending IS NOT NULL AND OLD.state<>'failed')
      OR EXISTS (SELECT 1 FROM search.public_filter_execution WHERE partition_no=OLD.partition_no AND page_id=OLD.id)
      OR EXISTS (SELECT 1 FROM search.public_filter_reference WHERE (partition_no,observation)=(OLD.partition_no,OLD.observation))
      OR EXISTS (SELECT 1 FROM search.public_filter_pit WHERE (partition_no,observation)=(OLD.partition_no,OLD.observation))
    THEN RAISE EXCEPTION 'Native page obligations have not drained' USING ERRCODE='23514'; END IF;
    RETURN OLD;
  END IF;
  completed_first := OLD.state='open' AND NEW.state='sealed'
    AND OLD.rounds=1 AND NEW.rounds=1 AND OLD.boundary IS NULL AND OLD.boundary_consumed=0
    AND OLD.tail IS NULL AND OLD.tail_consumed IS NULL AND OLD.pending IS NOT NULL
    AND NEW.pending IS NULL AND NEW.tail=OLD.pending
    AND EXISTS (SELECT FROM search.public_filter_execution e
      WHERE (e.partition_no,e.observation,e.id,e.page_id)=(OLD.partition_no,OLD.observation,OLD.pending,OLD.id)
        AND e.page_ordinal=1 AND e.page_parent IS NULL AND e.page_consumed=0
        AND e.page_engine_started AND e.page_status='complete' AND e.consumer_window IS NOT NULL
        AND e.page_size=OLD.charged AND NEW.tail_consumed BETWEEN 0 AND e.page_raw
        AND NEW.charged=OLD.charged-e.page_size+e.page_raw);
  IF NEW.work IS DISTINCT FROM OLD.work
    AND NOT search.public_filter_coverage_work_advances(OLD.work,NEW.work) THEN
    RAISE EXCEPTION 'Native page work cannot refund reservations' USING ERRCODE='23514';
  END IF;
  IF (NEW.partition_no,NEW.id,NEW.observation,NEW.registration,NEW.definition,NEW.consumer,NEW.deadline,NEW.reference_token,
      NEW.boundary,NEW.boundary_consumed,NEW.boundary_window,NEW.ceiling)
    IS DISTINCT FROM (OLD.partition_no,OLD.id,OLD.observation,OLD.registration,OLD.definition,OLD.consumer,OLD.deadline,OLD.reference_token,
      OLD.boundary,OLD.boundary_consumed,OLD.boundary_window,OLD.ceiling)
    OR NEW.revision<>OLD.revision+1
    OR NOT ((OLD.state='planned' AND NEW.state IN ('open','failed'))
      OR (OLD.state='open' AND NEW.state IN ('open','sealed','failed'))
      OR (OLD.state='sealed' AND NEW.state IN ('finished','failed')))
    OR ((OLD.state<>'open' OR NEW.state<>'open') AND NOT (completed_first IS TRUE) AND
      ((NEW.rounds,NEW.charged,NEW.tail,NEW.pending)
        IS DISTINCT FROM (OLD.rounds,OLD.charged,OLD.tail,OLD.pending)
       OR (NEW.tail_consumed IS DISTINCT FROM OLD.tail_consumed AND NOT (
         OLD.state='open' AND NEW.state='sealed' AND OLD.tail_consumed IS NULL AND NEW.tail_consumed IS NOT NULL
         AND EXISTS (SELECT FROM search.public_filter_execution e
           WHERE (e.partition_no,e.observation,e.id)=(OLD.partition_no,OLD.observation,OLD.tail)
             AND e.page_id=OLD.id AND e.page_status='complete' AND NEW.tail_consumed<=e.page_raw)))))
    OR (OLD.state='open' AND NEW.state='open' AND NOT (
      (OLD.pending IS NULL AND NEW.pending IS NOT NULL AND NEW.rounds=OLD.rounds+1 AND NEW.tail IS NOT DISTINCT FROM OLD.tail
        AND NEW.charged>OLD.charged AND NEW.tail_consumed IS NOT DISTINCT FROM OLD.tail_consumed)
      OR (OLD.pending IS NOT NULL AND NEW.pending IS NULL AND NEW.rounds=OLD.rounds AND NEW.tail=OLD.pending
        AND NEW.charged<=OLD.charged AND NEW.tail_consumed IS NULL)
      OR (OLD.pending IS NULL AND NEW.pending IS NULL AND NEW.tail IS NOT DISTINCT FROM OLD.tail
        AND OLD.tail IS NOT NULL
        AND NEW.rounds=OLD.rounds AND NEW.charged=OLD.charged
        AND OLD.tail_consumed IS NULL AND NEW.tail_consumed IS NOT NULL)
      -- Persist a funded command without changing its pending custody. This is
      -- used by the same atomic engine-fence statement, before external I/O.
      OR (OLD.pending IS NOT NULL AND NEW.pending=OLD.pending
        AND (NEW.rounds,NEW.charged,NEW.tail,NEW.tail_consumed)
          IS NOT DISTINCT FROM (OLD.rounds,OLD.charged,OLD.tail,OLD.tail_consumed)
        AND NEW.work IS DISTINCT FROM OLD.work
        AND (semantic.public_filter_native_json(NEW.work::jsonb)->>'statements')::numeric
          >(semantic.public_filter_native_json(OLD.work::jsonb)->>'statements')::numeric
        AND (semantic.public_filter_native_json(NEW.work::jsonb)->>'frontierWrites')::numeric
          >(semantic.public_filter_native_json(OLD.work::jsonb)->>'frontierWrites')::numeric)))
    OR (NEW.state IN ('sealed','finished') AND (NEW.pending IS NOT NULL OR NEW.tail IS NULL
      OR NEW.tail_consumed IS NULL OR NEW.rounds=0))
  THEN RAISE EXCEPTION 'Invalid native page transition' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;

-- migrate:down
CREATE OR REPLACE FUNCTION search.guard_public_filter_coverage_page() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.state<>'planned' OR NEW.revision<>1 OR NEW.rounds<>0 OR NEW.charged<>0
      OR NEW.tail IS NOT NULL OR NEW.tail_consumed IS NOT NULL OR NEW.pending IS NOT NULL THEN
      RAISE EXCEPTION 'Native page must begin with a closed plan' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP='DELETE' THEN
    PERFORM 1 FROM search.public_filter_observation WHERE (partition_no,observation)=(OLD.partition_no,OLD.observation)
      AND state IN ('closing','closed') FOR UPDATE;
    -- A failed reservation is retired only with its drained original observation.
    -- Never clear or refund it to make an uncertain execution appear completed.
    IF NOT FOUND OR (OLD.pending IS NOT NULL AND OLD.state<>'failed')
      OR EXISTS (SELECT 1 FROM search.public_filter_execution WHERE partition_no=OLD.partition_no AND page_id=OLD.id)
      OR EXISTS (SELECT 1 FROM search.public_filter_reference WHERE (partition_no,observation)=(OLD.partition_no,OLD.observation))
      OR EXISTS (SELECT 1 FROM search.public_filter_pit WHERE (partition_no,observation)=(OLD.partition_no,OLD.observation))
    THEN RAISE EXCEPTION 'Native page obligations have not drained' USING ERRCODE='23514'; END IF;
    RETURN OLD;
  END IF;
  IF NEW.work IS DISTINCT FROM OLD.work
    AND NOT search.public_filter_coverage_work_advances(OLD.work,NEW.work) THEN
    RAISE EXCEPTION 'Native page work cannot refund reservations' USING ERRCODE='23514';
  END IF;
  IF (NEW.partition_no,NEW.id,NEW.observation,NEW.registration,NEW.definition,NEW.consumer,NEW.deadline,NEW.reference_token,
      NEW.boundary,NEW.boundary_consumed,NEW.boundary_window,NEW.ceiling)
    IS DISTINCT FROM (OLD.partition_no,OLD.id,OLD.observation,OLD.registration,OLD.definition,OLD.consumer,OLD.deadline,OLD.reference_token,
      OLD.boundary,OLD.boundary_consumed,OLD.boundary_window,OLD.ceiling)
    OR NEW.revision<>OLD.revision+1
    OR NOT ((OLD.state='planned' AND NEW.state IN ('open','failed'))
      OR (OLD.state='open' AND NEW.state IN ('open','sealed','failed'))
      OR (OLD.state='sealed' AND NEW.state IN ('finished','failed')))
    OR ((OLD.state<>'open' OR NEW.state<>'open') AND
      ((NEW.rounds,NEW.charged,NEW.tail,NEW.pending)
        IS DISTINCT FROM (OLD.rounds,OLD.charged,OLD.tail,OLD.pending)
       OR (NEW.tail_consumed IS DISTINCT FROM OLD.tail_consumed AND NOT (
         OLD.state='open' AND NEW.state='sealed' AND OLD.tail_consumed IS NULL AND NEW.tail_consumed IS NOT NULL
         AND EXISTS (SELECT FROM search.public_filter_execution e
           WHERE (e.partition_no,e.observation,e.id)=(OLD.partition_no,OLD.observation,OLD.tail)
             AND e.page_id=OLD.id AND e.page_status='complete' AND NEW.tail_consumed<=e.page_raw)))))
    OR (OLD.state='open' AND NEW.state='open' AND NOT (
      (OLD.pending IS NULL AND NEW.pending IS NOT NULL AND NEW.rounds=OLD.rounds+1 AND NEW.tail IS NOT DISTINCT FROM OLD.tail
        AND NEW.charged>OLD.charged AND NEW.tail_consumed IS NOT DISTINCT FROM OLD.tail_consumed)
      OR (OLD.pending IS NOT NULL AND NEW.pending IS NULL AND NEW.rounds=OLD.rounds AND NEW.tail=OLD.pending
        AND NEW.charged<=OLD.charged AND NEW.tail_consumed IS NULL)
      OR (OLD.pending IS NULL AND NEW.pending IS NULL AND NEW.tail IS NOT DISTINCT FROM OLD.tail
        AND OLD.tail IS NOT NULL
        AND NEW.rounds=OLD.rounds AND NEW.charged=OLD.charged
        AND OLD.tail_consumed IS NULL AND NEW.tail_consumed IS NOT NULL)
      -- Persist a funded command without changing its pending custody. This is
      -- used by the same atomic engine-fence statement, before external I/O.
      OR (OLD.pending IS NOT NULL AND NEW.pending=OLD.pending
        AND (NEW.rounds,NEW.charged,NEW.tail,NEW.tail_consumed)
          IS NOT DISTINCT FROM (OLD.rounds,OLD.charged,OLD.tail,OLD.tail_consumed)
        AND NEW.work IS DISTINCT FROM OLD.work
        AND (semantic.public_filter_native_json(NEW.work::jsonb)->>'statements')::numeric
          >(semantic.public_filter_native_json(OLD.work::jsonb)->>'statements')::numeric
        AND (semantic.public_filter_native_json(NEW.work::jsonb)->>'frontierWrites')::numeric
          >(semantic.public_filter_native_json(OLD.work::jsonb)->>'frontierWrites')::numeric)))
    OR (NEW.state IN ('sealed','finished') AND (NEW.pending IS NOT NULL OR NEW.tail IS NULL
      OR NEW.tail_consumed IS NULL OR NEW.rounds=0))
  THEN RAISE EXCEPTION 'Invalid native page transition' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;
