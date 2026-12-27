-- A retraction can remove a Global membership or a local pin. A slot with no
-- adoption history cannot have published this imported candidate.
SELECT c.statement, c.candidate_id::text, c.release, c.rank, c.view_order, c.revision, c.relation,
       s.type, c.erasure_private,
       EXISTS (
         SELECT FROM semantic.adoption a
         WHERE (a.route, a.subject_id, a.slot_id) = (c.route, c.subject_id, c.slot_id)
       ) AS adopted,
       (SELECT r.context_id::text FROM semantic.relation_context_slot r
        WHERE (r.route, r.subject_id, r.slot_id) = (c.route, c.subject_id, c.slot_id)
        ORDER BY r.context_id DESC LIMIT 1) AS through
FROM semantic.candidate c
JOIN semantic.subject s USING (route, subject_id)
JOIN semantic.retraction t USING (route, subject_id, candidate_id)
WHERE (c.route, c.subject_id, c.slot_id, c.candidate_id) =
      (:route::integer, :subject_id::uuid, :slot_id::uuid, :candidate_id::uuid)
  AND c.relation AND c.property = :property::text AND t.revision = :revision::integer
  AND s.visibility = 'visible'
LIMIT 1;
