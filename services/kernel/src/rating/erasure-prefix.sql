-- Probe only an actor-leading index within the sealed, still active prefix.
-- Unavailable homes and routing changes never count as negative observations.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :voter_id::uuid AS voter_id,
         :first::integer AS lo, :end_partition::integer AS hi
)
SELECT
  (SELECT v.route FROM rating.population_vote v
   WHERE v.voter_id=i.voter_id AND v.route >= i.lo*16 AND v.route < i.hi*16
   ORDER BY v.route, v.question_id, v.population_id, v.target_id LIMIT 1) AS "voteRoute",
  (SELECT r.route FROM rating.population_vote_removal r
   WHERE r.voter_id=i.voter_id AND r.route >= i.lo*16 AND r.route < i.hi*16
   ORDER BY r.route, r.question_id, r.population_id, r.target_id LIMIT 1) AS "removalRoute",
  (SELECT b.route FROM rating.classification_contribution b
   WHERE b.actor_id=i.voter_id AND b.route >= i.lo*16 AND b.route < i.hi*16
   ORDER BY b.route,b.subject_id,b.association_id LIMIT 1) AS "ballotRoute",
  LEAST(
    (SELECT q.erasure_home FROM rating.question q
     WHERE NOT q.personal AND q.owner_id=i.voter_id AND q.erasure_home>=i.lo AND q.erasure_home<i.hi
     ORDER BY q.erasure_home,q.id LIMIT 1),
    (SELECT r.erasure_home FROM rating.question_label_revision r
     WHERE r.author_id=i.voter_id AND r.erasure_home>=i.lo AND r.erasure_home<i.hi
     ORDER BY r.erasure_home,r.question_id,r.revision LIMIT 1)
  ) AS "authorHome",
  delivery.route AS "deliveryRoute",delivery.consumer
FROM core.history_family_domain d CROSS JOIN input i
LEFT JOIN LATERAL (
  SELECT r.route,r.consumer FROM rating.realm_rank_delivery r
  WHERE r.key[1]=i.voter_id AND r.route >= i.lo*16 AND r.route < i.hi*16
  ORDER BY r.route,r.consumer,r.key LIMIT 1
) delivery ON true
WHERE d.singleton AND d.generation=:generation::text::bigint
  AND i.hi - i.lo BETWEEN 1 AND 16
  AND (i.hi=i.lo+1 OR EXISTS(SELECT FROM core.partition_coverage WHERE singleton AND ready FOR SHARE))
  AND NOT EXISTS (
    SELECT FROM generate_series(i.lo, i.hi-1) AS home
    WHERE (
      SELECT true FROM core.history_seal s JOIN core.partition p USING (partition_no)
      WHERE s.partition_no=home AND s.account_route=i.route AND s.account_id=i.voter_id
        AND s.barrier_id=i.voter_id AND s.phase IN ('sealed','complete')
        AND p.write_state='active' AND p.moved_to IS NULL
      LIMIT 1
    ) IS NOT TRUE
  )
LIMIT 1 FOR SHARE OF d;
