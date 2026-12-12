-- Fact and Source membership writes have finished on this transaction. Count
-- the visible Book before taking its Page point. Keep any retained repair state.
WITH bound AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :subject_id::uuid AS id, :partition::integer AS home
), counted AS (
  UPDATE semantic.partition_subjects
  SET visible = visible + 1
  FROM bound
  WHERE partition_no = bound.home AND bound.home = bound.route / 16
  RETURNING partition_no
), opened AS (
  INSERT INTO semantic.subject_page_publication (route, subject_id, readiness)
  SELECT bound.route, bound.id, 'ready'
  FROM counted JOIN bound ON bound.home = counted.partition_no
  ON CONFLICT (route, subject_id) DO UPDATE SET readiness = 'ready'
  RETURNING generation, readiness, change_position, completed_position, public_effective_at, evidence, witnesses
)
SELECT semantic.seal_record_source_set(bound.home, :transaction::uuid, :revision::integer) AS sealed,
       opened.generation::text, opened.readiness, opened.change_position::text, opened.completed_position::text,
       opened.public_effective_at::text, opened.evidence, opened.witnesses,
       -- Only direct visible identities and a proven absence of candidate Source owners
       -- can use the submitted values without reading redirects and disclosure fences.
       NOT EXISTS (
         SELECT FROM unnest(:target_routes::integer[], :target_ids::uuid[], :target_homes::integer[])
           AS target(route, id, home)
         LEFT JOIN LATERAL (
           SELECT s.subject_id FROM semantic.subject s
           WHERE (s.route, s.subject_id) = (target.route, target.id)
             AND s.route >= target.home * 16 AND s.route < (target.home + 1) * 16
             AND s.visibility = 'visible'
           LIMIT 1
         ) visible ON true
         LEFT JOIN LATERAL (
           SELECT r.target FROM semantic.redirect r
           WHERE (r.route, r.subject_id) = (target.route, target.id)
             AND r.route >= target.home * 16 AND r.route < (target.home + 1) * 16
           ORDER BY r.sequence DESC LIMIT 1
         ) redirect ON true
         WHERE visible.subject_id IS NULL OR redirect.target IS NOT NULL
       ) AND NOT EXISTS (
         SELECT FROM unnest(:candidate_ids::uuid[]) AS candidate(id)
         CROSS JOIN LATERAL (
           SELECT FROM semantic.subject_page_source s
           WHERE (s.route, s.subject_id, s.candidate_id) = (bound.route, bound.id, candidate.id)
             AND s.route >= bound.home * 16 AND s.route < (bound.home + 1) * 16
           LIMIT 1
         ) owner
       ) AS direct
FROM opened CROSS JOIN bound
LIMIT 1;
