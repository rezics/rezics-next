WITH retained AS MATERIALIZED (
  SELECT o.book_rank_copy_cut AS original,r.consumer,
    search.discovery_book_rank_copy_cut($4,$5) AS current
  FROM search.public_filter_observation o
  JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(o.partition_no,o.registration)
  WHERE (o.partition_no,o.observation)=(0,$1) AND o.queried=$2 AND o.state='open'
    AND r.physical_target=$4 AND r.state='active'
), scope AS MATERIALIZED (
  SELECT original,current,consumer,
    (original->>'allocation'=current->>'allocation' AND original->>'lineage'=current->>'lineage'
      AND jsonb_array_length(original->'lanes')=4
      AND jsonb_array_length(current->'lanes')=4) IS TRUE AS same_writer
  FROM retained
), lanes AS MATERIALIZED (
  SELECT l.lane,(s.original->'lanes'->>l.lane)::bigint AS since
  FROM scope s CROSS JOIN generate_series(0,3) l(lane)
  LEFT JOIN search.public_filter_repair_authority clock ON (clock.physical_target,clock.lane)=($4,l.lane)
  WHERE s.same_writer AND s.original IS DISTINCT FROM s.current
    AND (s.original->'lanes'->>l.lane)::bigint BETWEEN
      coalesce(clock.book_rank_floor,0) AND (s.current->'lanes'->>l.lane)::bigint
), predicate AS MATERIALIZED (
  SELECT search.book_rank_registered_predicate(consumer) AS filter,
    (current->'scope'='true'::jsonb) IS TRUE AS scoped FROM scope
  WHERE same_writer AND original IS DISTINCT FROM current
), changed AS MATERIALIZED (
  SELECT copy.route,copy.source_id::text AS id,copy.position::text AS version,copy.deleted,
    CASE WHEN copy.settled THEN search.book_rank_filter_excludes(copy.book_rank_filter,predicate.filter)
      WHEN predicate.scoped THEN search.book_rank_filter_excludes(copy.book_rank_filter,predicate.filter)
        AND search.book_rank_filter_excludes(copy.book_rank_previous_filter,predicate.filter)
      ELSE search.book_rank_filter_excludes(copy.book_rank_filter)
        AND search.book_rank_filter_excludes(copy.book_rank_previous_filter) END AS disjoint
  FROM (SELECT * FROM lanes WHERE (SELECT count(*) FROM lanes)=4) lane
  CROSS JOIN predicate
  CROSS JOIN LATERAL (
    SELECT c.route,c.source_id,c.position,c.deleted,c.settled,c.book_rank_filter,c.book_rank_previous_filter
    FROM search.discovery_copy c
    WHERE (c.prefix,c.generation,(c.route/16)%4)=($3::text,$6::bigint,lane.lane)
      AND c.kind='schema:Book' AND c.book_rank_revision>lane.since
    ORDER BY c.book_rank_revision LIMIT ($7::integer+1)
  ) copy LIMIT ($7::integer+1)
)
SELECT CASE WHEN NOT same_writer THEN 'unproven'
    WHEN original=current THEN 'complete'
    WHEN (SELECT count(*) FROM lanes)<>4 THEN 'unproven'
    WHEN (SELECT count(*) FROM changed)>$7 THEN 'overflow' ELSE 'complete' END AS status,
  original AS original_cut,current AS copy_cut,
  (SELECT count(*)::integer FROM changed) AS examined,
  coalesce((SELECT jsonb_agg(jsonb_build_object('route',route,'id',id,'version',version))
    FROM changed WHERE NOT deleted AND NOT disjoint),'[]'::jsonb) AS live
FROM scope
