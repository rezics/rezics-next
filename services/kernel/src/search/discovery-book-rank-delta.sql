WITH input(prefix,physical,index_uuid,generation,ceiling) AS (
  VALUES ($3::text,$4::text,$5::text,$6::bigint,$7::integer)
), retained AS MATERIALIZED (
  SELECT o.book_rank_copy_cut AS original,r.consumer,b.book_request_capture AS request_capture,false AS index_settled,
    search.discovery_book_rank_copy_cut(i.physical,i.index_uuid) AS current
  FROM search.public_filter_observation o
  JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(o.partition_no,o.registration)
  LEFT JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=
    (o.partition_no,CASE WHEN o.consumer_bootstrap ~ '^0:[0-9a-f-]{36}$' THEN substr(o.consumer_bootstrap,3)::uuid END)
  CROSS JOIN input i
  WHERE b.book_request_capture IS NOT DISTINCT FROM $8::text
    AND (b.book_request_capture IS NULL OR (b.state='adopted' AND b.queried=o.observation
      AND o.observation='0:'||b.bootstrap::text AND semantic.discovery_book_request_parent_current(
        r.physical_target,i.index_uuid,r.id,b.read_definition,b.coverage_publication)))
    AND (o.partition_no,o.observation)=(0,$1) AND o.queried=$2 AND o.state='open'
    AND r.physical_target=i.physical AND r.state='active'
), scope AS MATERIALIZED (
  SELECT original,current,consumer,request_capture,index_settled,
    (original->>'allocation'=current->>'allocation' AND original->>'lineage'=current->>'lineage'
      AND jsonb_array_length(original->'lanes')=4
      AND jsonb_array_length(current->'lanes')=4) IS TRUE AS same_writer
  FROM retained
), lanes AS MATERIALIZED (
  SELECT l.lane,(s.original->'lanes'->>l.lane)::bigint AS since
  FROM scope s CROSS JOIN input i CROSS JOIN generate_series(0,3) l(lane)
  LEFT JOIN search.public_filter_repair_authority clock ON (clock.physical_target,clock.lane)=(i.physical,l.lane)
  WHERE s.same_writer AND s.original IS DISTINCT FROM s.current
    AND (s.original->'lanes'->>l.lane)::bigint BETWEEN
      coalesce(clock.book_rank_floor,0) AND (s.current->'lanes'->>l.lane)::bigint
), predicate AS MATERIALIZED (
  SELECT CASE WHEN request_capture IS NULL THEN search.book_rank_registered_predicate(consumer)
    ELSE (SELECT rank_predicate FROM semantic.discovery_book_view_shape(request_capture,true)) END AS filter,
    (current->'scope'='true'::jsonb) IS TRUE AS scoped,index_settled FROM scope
  WHERE same_writer AND original IS DISTINCT FROM current
), candidates AS MATERIALIZED (
  SELECT predicate.*,
    (SELECT range_agg(search.book_rank_keyword_range(tag::uuid,tag::uuid,'[]'))
     FROM jsonb_array_elements_text(CASE WHEN index_settled THEN filter->'keywords' END) tag) AS keywords,
    CASE WHEN index_settled THEN
      numrange((filter#>>'{wordCount,gte}')::numeric,(filter#>>'{wordCount,lte}')::numeric,'[]')
    END AS words
  FROM predicate
), changed AS MATERIALIZED (
  SELECT copy.route,copy.source_id::text AS id,copy.position::text AS version,copy.deleted,
    CASE WHEN copy.settled THEN search.book_rank_filter_excludes(copy.book_rank_filter,candidates.filter)
      WHEN candidates.scoped THEN search.book_rank_filter_excludes(copy.book_rank_filter,candidates.filter)
        AND search.book_rank_filter_excludes(copy.book_rank_previous_filter,candidates.filter)
      ELSE search.book_rank_filter_excludes(copy.book_rank_filter)
        AND search.book_rank_filter_excludes(copy.book_rank_previous_filter) END AS disjoint
  FROM (SELECT * FROM lanes WHERE (SELECT count(*) FROM lanes)=4) lane
  CROSS JOIN candidates CROSS JOIN input i
  CROSS JOIN LATERAL (
    (SELECT c.route,c.source_id,c.position,c.deleted,c.settled,c.book_rank_filter,c.book_rank_previous_filter
     FROM search.discovery_copy c
     WHERE candidates.keywords IS NULL
       AND (c.prefix,c.generation,(c.route/16)%4)=(i.prefix,i.generation,lane.lane)
       AND c.kind='schema:Book' AND c.book_rank_revision>lane.since
     ORDER BY c.book_rank_revision LIMIT (i.ceiling+1))
    UNION ALL
    -- The same snapshot's global or registered cut proves all pending intents disjoint.
    SELECT c.route,c.source_id,c.position,false,true,c.book_rank_filter,NULL::jsonb
    FROM search.book_rank_settled_delta(i.prefix,i.generation,lane.lane,lane.since,candidates.keywords,
      candidates.words,i.ceiling) c
  ) copy LIMIT (SELECT ceiling+1 FROM input)
)
SELECT CASE WHEN NOT same_writer THEN 'unproven'
    WHEN original=current THEN 'complete'
    WHEN (SELECT count(*) FROM lanes)<>4 THEN 'unproven'
    WHEN (SELECT count(*) FROM changed)>(SELECT ceiling FROM input) THEN 'overflow' ELSE 'complete' END AS status,
  original AS original_cut,current AS copy_cut,
  (SELECT count(*)::integer FROM changed) AS examined,
  coalesce((SELECT jsonb_agg(jsonb_build_object('route',route,'id',id,'version',version))
    FROM changed WHERE NOT deleted AND NOT disjoint),'[]'::jsonb) AS live
FROM scope
