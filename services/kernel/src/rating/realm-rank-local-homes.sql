-- The singleton also fences an empty union. Every joined fact belongs to the same home.
WITH topology AS MATERIALIZED (
  SELECT generation FROM core.partition_coverage WHERE singleton AND ready
), occupied AS MATERIALIZED (
  SELECT partition_no, canonical_generation FROM semantic.partition_subjects
  WHERE canonical_populated LIMIT 4097
), retained AS MATERIALIZED (
  SELECT partition_no, generation FROM rating.realm_rank_generation
  WHERE question_id = :question_id::uuid AND population_id = :population_id::uuid LIMIT 4097
), homes AS (
  SELECT partition_no, occupied.canonical_generation, retained.generation
  FROM occupied FULL JOIN retained USING (partition_no)
)
SELECT topology.generation::text AS placement, h.partition_no AS partition,
       p.epoch, p.position::text AS position, p.write_state AS state,
       h.canonical_generation::text AS generation, h.generation::text AS publication,
       c.canonical_generation::text AS covered, c.revision::text AS revision,
       c.building_generation IS NOT NULL OR c.after_question IS NOT NULL AS building,
       CASE WHEN :active::boolean AND h.canonical_generation IS NULL AND h.generation IS NOT NULL THEN EXISTS (
         SELECT 1 FROM rating.realm_rank r
         WHERE r.partition_no = h.partition_no AND r.question_id = :question_id::uuid
           AND r.population_id = :population_id::uuid AND r.question_identity = :identity::text
           AND r.prior_generation = :prior_generation::bigint AND r.prior_epoch = :prior_epoch::integer
         OFFSET 0
       ) ELSE false END AS orphan,
       CASE WHEN :active::boolean AND h.canonical_generation IS NOT NULL THEN EXISTS (
         SELECT 1 FROM rating.public_figure f
         WHERE f.partition_no = h.partition_no AND f.question_id = :question_id::uuid
           AND f.population_id = :population_id::uuid AND f.question_identity = :identity::text
           AND f.published_prior_generation = :prior_generation::bigint AND f.prior_epoch = :prior_epoch::integer
           AND f.pending_position IS NOT NULL AND f.score IS NOT NULL
         OFFSET 0
       ) ELSE false END AS pending
FROM topology
LEFT JOIN homes h ON true
LEFT JOIN core.partition p ON p.partition_no = h.partition_no
LEFT JOIN rating.realm_rank_canonical_state c ON c.partition_no = h.partition_no
ORDER BY h.partition_no LIMIT 4097;
