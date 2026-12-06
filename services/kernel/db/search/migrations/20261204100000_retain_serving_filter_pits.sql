-- migrate:up

CREATE FUNCTION search.retain_serving_filter_pits(text,text,jsonb)
RETURNS TABLE(id text,reference_token uuid,rank_scoped boolean,rank_history_used boolean)
LANGUAGE plpgsql VOLATILE AS $$
#variable_conflict use_column
BEGIN
  IF current_setting('transaction_isolation') NOT IN ('read committed','read uncommitted') THEN
    RAISE EXCEPTION USING ERRCODE='PFT01', MESSAGE='PIT retention requires a fresh publication snapshot';
  END IF;

  -- The write must take its own snapshot after publication releases this lock.
  PERFORM pg_advisory_xact_lock_shared(hashtextextended($1,741));
  RETURN QUERY
  WITH input(physical,incarnation,claims,now_ms) AS (
    VALUES ($1,$2,$3,floor(extract(epoch FROM clock_timestamp())*1000)::bigint)
  ),
  target AS MATERIALIZED (
    SELECT t.partition_no,t.physical_target FROM input,search.lock_retained_copy_target(0,input.physical) t
    WHERE t.incarnation=input.incarnation AND NOT EXISTS (
      SELECT 1 FROM search.identity_writer_gate g
      WHERE g.partition_no=0 AND g.physical_target=input.physical AND g.publication_fence IS NOT NULL
    )
  ), registered AS MATERIALIZED (
    SELECT t.partition_no,i.* FROM input CROSS JOIN target t
    JOIN search.public_filter_registration r USING(partition_no,physical_target)
    JOIN jsonb_to_recordset(input.claims) AS i(registration text,bootstrap uuid,observation text,
      consumer text,queried text,covered text,expires bigint,hash text,pit text,previous_work text,retained_work text,
      book_rank_copy_cut jsonb,require_book_rank boolean,allow_rank_history boolean,
      reference_token uuid,reference_deadline bigint)
      ON i.registration=r.id AND i.consumer=r.consumer
    WHERE r.state='active'
    ORDER BY r.id,i.bootstrap FOR SHARE OF r
  ), current_book_rank AS MATERIALIZED (
    SELECT search.discovery_book_rank_copy_cut(input.physical,input.incarnation) AS cut
    FROM input WHERE EXISTS (
      SELECT FROM registered WHERE book_rank_copy_cut IS NOT NULL
        AND (book_rank_copy_cut->'scope'='true'::jsonb) IS NOT TRUE
    )
  ), ranked AS MATERIALIZED (
    SELECT r.*,CASE
      WHEN r.book_rank_copy_cut->'scope'='true'::jsonb
        THEN search.discovery_book_rank_registered_cut(input.physical,input.incarnation,r.consumer)
      WHEN r.book_rank_copy_cut IS NOT NULL THEN (SELECT cut FROM current_book_rank)
    END AS current_rank
    FROM registered r CROSS JOIN input
  ), changed AS MATERIALIZED (
    SELECT r.*,CASE WHEN r.allow_rank_history AND r.book_rank_copy_cut IS NOT NULL
        AND r.book_rank_copy_cut IS DISTINCT FROM r.current_rank
      THEN CASE WHEN r.book_rank_copy_cut->'scope'='true'::jsonb THEN r.current_rank
        ELSE search.discovery_book_rank_registered_cut(input.physical,input.incarnation,r.consumer) END
    END AS terminal_rank
    FROM ranked r CROSS JOIN input
  ), qualified AS MATERIALIZED (
    SELECT r.*,CASE WHEN r.book_rank_copy_cut=r.current_rank THEN r.current_rank
      WHEN r.terminal_rank IS NOT NULL AND search.discovery_book_pit_open_excludes(
        input.physical,r.consumer,r.book_rank_copy_cut,r.terminal_rank
      ) THEN r.terminal_rank
    END AS retained_rank
    FROM changed r CROSS JOIN input
  ), claimed AS (
    UPDATE search.public_filter_pit_claim c SET state='retained',consumer_work=coalesce(i.retained_work,c.consumer_work)
    FROM input,qualified i,semantic.public_filter_bootstrap b
    WHERE (c.partition_no,c.registration,c.bootstrap)=(i.partition_no,i.registration,i.bootstrap)
      AND c.state='opening' AND c.consumer_work IS NOT NULL AND c.deadline>input.now_ms
      AND ((i.previous_work IS NULL AND i.retained_work IS NULL)
        OR (i.previous_work=c.consumer_work AND i.retained_work IS NOT NULL))
      AND (b.partition_no,b.bootstrap)=(c.partition_no,c.bootstrap) AND b.state='begun'
      AND b.snapshot_kind='pit' AND b.queried IS NULL AND b.coverage_publication IS NOT NULL
      AND b.publication_job IS NULL
      AND (i.reference_token IS NULL OR (i.require_book_rank AND i.expires>input.now_ms AND i.reference_deadline>input.now_ms))
      AND (i.require_book_rank IS NOT TRUE OR i.retained_rank IS NOT NULL)
    RETURNING c.partition_no,c.bootstrap
  ), retained AS (
    INSERT INTO search.public_filter_observation(
      partition_no,observation,registration,queried,covered,expires_at,state,book_rank_copy_cut)
    SELECT i.partition_no,i.observation,i.registration,i.queried,i.covered,i.expires,'open',
      i.retained_rank
      FROM claimed c JOIN qualified i USING(partition_no,bootstrap)
    RETURNING partition_no,observation,book_rank_copy_cut
  ), owned AS (
    INSERT INTO search.public_filter_pit(partition_no,observation,id,locator,state)
    SELECT o.partition_no,o.observation,i.hash,i.pit,'owned'
      FROM retained o JOIN registered i USING(partition_no,observation)
    RETURNING partition_no,observation
  ), referenced AS (
    INSERT INTO search.public_filter_reference(partition_no,observation,token,expires_at)
    SELECT o.partition_no,o.observation,i.reference_token,least(i.reference_deadline,input.now_ms+300000)
      FROM owned o JOIN retained r USING(partition_no,observation)
      JOIN registered i USING(partition_no,observation) CROSS JOIN input
    WHERE i.reference_token IS NOT NULL AND r.book_rank_copy_cut IS NOT NULL
    RETURNING partition_no,observation,token
  )
  SELECT o.observation AS id,f.token AS reference_token,
    r.book_rank_copy_cut->'scope'='true'::jsonb AS rank_scoped,
    (q.terminal_rank IS NOT NULL AND q.current_rank IS DISTINCT FROM q.book_rank_copy_cut) AS rank_history_used
  FROM owned o JOIN retained r USING(partition_no,observation) JOIN qualified q USING(partition_no,observation)
  LEFT JOIN referenced f USING(partition_no,observation);
END
$$;

-- migrate:down

DROP FUNCTION search.retain_serving_filter_pits(text,text,jsonb);
