-- migrate:up

CREATE FUNCTION semantic.discovery_book_capture_registration_bound(text,text,text,text,text)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT FROM search.public_filter_registration r
    JOIN search.public_filter_target t ON (t.partition_no,t.physical_target,t.incarnation)=(0,$2,$3)
    WHERE (r.partition_no,r.id,r.physical_target)=(0,$1,$2)
      AND r.consumer=$4 AND r.definition=$5 AND r.state='active'
      AND NOT EXISTS (SELECT FROM search.public_filter_registration other
        WHERE other.partition_no=0 AND other.physical_target=r.physical_target AND other.state='active'
          AND md5(other.consumer)=md5(r.consumer) AND other.consumer=r.consumer AND other.id<>r.id)
  )
$$;

CREATE FUNCTION search.open_ranked_book_pit_claim(text,uuid,text,bigint,text,text,text,boolean)
RETURNS TABLE(consumer text,cut jsonb) LANGUAGE sql VOLATILE AS $$
WITH eligible AS MATERIALIZED (
  SELECT c.bootstrap,c.deadline,r.consumer,t.physical_target,t.incarnation
  FROM search.public_filter_pit_claim c
  JOIN semantic.public_filter_bootstrap b USING(partition_no,bootstrap)
  JOIN core.partition p USING(partition_no)
  JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(c.partition_no,c.registration)
  JOIN search.public_filter_target t ON (t.partition_no,t.physical_target)=(r.partition_no,r.physical_target)
  WHERE (c.partition_no,c.registration,c.bootstrap)=(0,$1,$2)
    AND b.state='begun' AND b.queried IS NULL AND b.coverage_publication IS NOT NULL
    AND b.snapshot_kind='pit' AND b.consumer=$3 AND p.epoch=b.owner_epoch AND p.write_state='active'
    AND c.state='new' AND c.deadline>$4
    AND (($7::text IS NOT NULL AND c.consumer_work IS NULL) OR ($7::text IS NULL AND c.consumer_work IS NOT NULL))
    AND r.state='active' AND r.consumer=$5 AND t.incarnation=$6
  FOR UPDATE OF c
), qualified AS MATERIALIZED (
  SELECT *,CASE WHEN $8 THEN search.discovery_book_rank_registered_cut(physical_target,incarnation,consumer)
      ELSE search.discovery_book_rank_copy_cut(physical_target,incarnation) END AS cut FROM eligible
  WHERE deadline>floor(extract(epoch FROM clock_timestamp())*1000)::bigint
), opened AS (
  UPDATE search.public_filter_pit_claim c SET state='opening',consumer_work=coalesce($7::text,c.consumer_work)
  FROM qualified q
  WHERE (c.partition_no,c.registration,c.bootstrap)=(0,$1,q.bootstrap) AND c.state='new' AND q.cut IS NOT NULL
  RETURNING q.consumer,q.cut
)
SELECT consumer,cut FROM opened
UNION ALL SELECT NULL,NULL FROM qualified WHERE cut IS NULL
$$;

CREATE FUNCTION semantic.attach_discovery_book_pit(
  text,text,uuid,text[],uuid,text,text,text,integer,text,bigint,text,text,
  text[] DEFAULT NULL,bigint DEFAULT NULL
) RETURNS TABLE(
  bootstrap uuid,read_definition text,consumer text,snapshot_kind text,owner_epoch integer,state text,
  queried text,coverage_publication text,coverage_generation text,withdrawal_digest text,
  ready_placement boolean,registration_bound boolean,rank_status text,rank_consumer text,rank_cut jsonb
) LANGUAGE plpgsql VOLATILE AS $$
#variable_conflict use_column
DECLARE
  attachment record;
  ranked record;
  admission text;
BEGIN
  WITH guest AS MATERIALIZED (
    SELECT 1 WHERE semantic.discovery_book_capture_registration_bound($10,$1,$2,$12,$13)
  ), parent AS MATERIALIZED (
    SELECT * FROM semantic.public_filter_mixed_coverage($1,$2,$3,NULL,$12)
    WHERE EXISTS (SELECT FROM guest)
  ), attached AS (
    INSERT INTO semantic.public_filter_bootstrap
      (partition_no,bootstrap,read_definition,request_key,consumer,snapshot_kind,native_snapshot,
       owner_epoch,source_position,state,coverage_generation,coverage_publication,book_withdrawals)
    SELECT 0,$5,$3,$6::text||':'||parent.job::text,$7,$8,pg_current_snapshot(),
           p.epoch,p.position,'begun',parent.generation,parent.job,NULL::jsonb
    FROM parent JOIN core.partition p ON p.partition_no=0 AND p.write_state='active' AND p.epoch=$9
    WHERE NOT EXISTS (
      SELECT FROM semantic.public_filter_effective_homes(parent.registration,parent.bootstrap,NULL,1)
    ) AND NOT EXISTS (
      SELECT FROM semantic.public_filter_privacy_pending k WHERE k.live AND k.input_key=ANY(parent.coverage_keys || $4::text[])
    ) AND NOT EXISTS (
      SELECT FROM semantic.public_filter_privacy_head h WHERE h.population_fenced
    )
    ON CONFLICT(partition_no,request_key) WHERE state='begun' AND coverage_publication IS NOT NULL
    DO UPDATE SET request_key=EXCLUDED.request_key
    RETURNING bootstrap,read_definition::text,consumer,snapshot_kind,owner_epoch,state,queried,
      coverage_publication::text,coverage_generation::text,
      encode(sha256(convert_to(book_withdrawals::text,'UTF8')),'hex') AS withdrawal_digest
  ), claimed AS (
    INSERT INTO search.public_filter_pit_claim(partition_no,registration,bootstrap,deadline,target_prefix,retry_after)
    SELECT 0,$10,bootstrap,$11,regexp_replace($1,'(subjects|discovery)-g[1-9][0-9]*$',''),$11 FROM attached
    RETURNING bootstrap
  )
  SELECT b.*,NULL::boolean AS ready_placement,true AS registration_bound INTO attachment FROM attached b JOIN claimed USING(bootstrap)
  UNION ALL SELECT NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,
    (SELECT ready FROM core.partition_coverage WHERE singleton), EXISTS (SELECT FROM guest)
  WHERE NOT EXISTS (SELECT FROM claimed);

  -- Finish attachment (including the registration FK) before taking the grant's
  -- fresh read-committed snapshot. Engine dispatch follows the outer commit.
  IF $14 IS NOT NULL AND attachment.bootstrap=$5
    AND current_setting('transaction_isolation')='read committed' THEN
    SELECT r.consumer,r.cut INTO ranked FROM search.open_ranked_book_pit_claim(
      $10,$5,$7,$15,$12,$2,$14[1]||attachment.coverage_publication||$14[2],true
    ) r;
    admission := CASE WHEN NOT FOUND THEN 'refused'
      WHEN ranked.consumer IS NULL THEN 'pending' ELSE 'granted' END;
    rank_consumer := ranked.consumer;
    rank_cut := ranked.cut;
  END IF;
  RETURN QUERY SELECT attachment.bootstrap,attachment.read_definition,attachment.consumer,attachment.snapshot_kind,
    attachment.owner_epoch,attachment.state,attachment.queried,attachment.coverage_publication,
    attachment.coverage_generation,attachment.withdrawal_digest,attachment.ready_placement,attachment.registration_bound,
    admission,rank_consumer,rank_cut;
END
$$;

-- migrate:down

DROP FUNCTION semantic.attach_discovery_book_pit(text,text,uuid,text[],uuid,text,text,text,integer,text,bigint,text,text,text[],bigint);
DROP FUNCTION search.open_ranked_book_pit_claim(text,uuid,text,bigint,text,text,text,boolean);
DROP FUNCTION semantic.discovery_book_capture_registration_bound(text,text,text,text,text);
