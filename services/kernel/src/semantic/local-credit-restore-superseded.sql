-- Only a newer withdrawal of this one retained candidate can retire a
-- pending positive page without another copy. Purge has its own proof.
SELECT c.candidate_id::text AS candidate_id
FROM semantic.candidate c
JOIN semantic.subject s USING (route, subject_id)
JOIN core.partition p ON p.partition_no = c.route / 16 AND p.write_state = 'active'
LEFT JOIN semantic.record_lifecycle l USING (route, subject_id, candidate_id)
LEFT JOIN semantic.hidden_candidate h USING (route, subject_id, candidate_id)
WHERE (c.route, c.subject_id, c.slot_id, c.candidate_id) =
      (:route::integer, :subject_id::uuid, :slot_id::uuid, :candidate_id::uuid)
  AND c.relation AND NOT c.erasure_private AND s.visibility = 'visible'
  AND s.security_revision > :security_revision::text::bigint
  AND (l.state = 'deleted' OR (COALESCE(l.state, 'active') = 'active'
       AND h.security_revision > :security_revision::text::bigint))
LIMIT 1;
