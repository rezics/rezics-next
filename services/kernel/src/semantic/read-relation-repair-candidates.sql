SELECT candidate.candidate_id::text,
  CASE
    WHEN NOT candidate.erasure_private AND subject.visibility = 'visible'
      AND COALESCE(lifecycle.state, 'active') = 'active' THEN 'available'
    WHEN candidate.erasure_private AND candidate.statement = '{}'::jsonb AND (
      EXISTS (
        -- A retained account-erasure receipt must still apply to this exact payload version.
        SELECT FROM semantic.erasure_source_disposition AS disposition
        JOIN semantic.erasure_source_commit AS committed USING (partition_no, transaction_id)
        WHERE (disposition.partition_no, disposition.store, disposition.record_key) =
          (home.partition_no, 'candidate', candidate.erasure_key)
          AND disposition.disposition = 'retained-nonpersonal' AND disposition.native_xmin = candidate.xmin::text
          AND disposition.xmin = committed.xmin AND committed.epoch = home.epoch AND committed.position <= home.position
      )
    ) THEN 'withdrawn'
    ELSE 'withheld'
  END AS state,
  NOT candidate.erasure_private AND COALESCE(lifecycle.state, 'active') IN ('active','deleted') AS retained,
  -- A newer native decision may own removal of a pending copy. Require
  -- a committed retraction publication for a whole-slot adoption. A restore
  -- can also yield to its exact later moderation or lifecycle withdrawal.
  NOT candidate.erasure_private AND subject.visibility = 'visible' AND (
    -- A committed withdrawal supersedes an earlier projection. Keep the candidate
    -- and its attribution intact so a later restoration can publish a fresh delta.
    (lifecycle.state='deleted' AND :source_revision::nullable(integer) IS NOT NULL AND EXISTS (
       SELECT FROM semantic.record_retention_commit AS proof
       WHERE (proof.route,proof.subject_id,proof.candidate_id,proof.deletion_generation) =
             (lifecycle.route,lifecycle.subject_id,lifecycle.candidate_id,lifecycle.deletion_generation)
         AND proof.transaction_id=lifecycle.deletion_transaction_id
         AND proof.epoch=home.epoch AND proof.position<=home.position
    )) OR
    (:source_revision::nullable(integer) IS NOT NULL AND EXISTS (
      SELECT FROM LATERAL (
        -- Only the first retraction can own repair. Further citations append
        -- revisions without repeating the membership transition.
        SELECT route, subject_id, revision FROM semantic.retraction
        WHERE (route, subject_id, candidate_id) = (candidate.route, candidate.subject_id, candidate.candidate_id)
        ORDER BY revision LIMIT 1
      ) r
      JOIN semantic.revision v USING (route, subject_id, revision)
      JOIN semantic.erasure_source_commit proof
        ON (proof.partition_no, proof.transaction_id) = (home.partition_no, v.recorded_transaction_id)
      JOIN semantic.relation_publication work
        ON (work.partition_no, work.origin_epoch, work.origin_position) = (proof.partition_no, proof.epoch, proof.position)
      WHERE r.revision > :source_revision::nullable(integer) AND v.kind = 'retract'
        AND work.publication_id = v.recorded_transaction_id
        AND work.origin_input -> 'globalVisibility' ->> 'action' = 'withdraw'
        AND work.origin_input ->> 'subject' = candidate.subject_id::text
        AND work.origin_input ->> 'slot' = candidate.slot_id::text
        AND work.origin_input ->> 'revision' = r.revision::text
        AND work.origin_input -> 'changes' -> 0 ->> 'statement' = candidate.candidate_id::text
    )) OR
    (:restore_security::nullable(text) IS NOT NULL AND subject.security_revision > CAST(:restore_security::nullable(text) AS bigint)
     AND (lifecycle.state = 'deleted' OR (COALESCE(lifecycle.state, 'active') = 'active' AND EXISTS (
       SELECT FROM semantic.hidden_candidate h
       WHERE (h.route, h.subject_id, h.candidate_id) = (candidate.route, candidate.subject_id, candidate.candidate_id)
         AND h.security_revision > CAST(:restore_security::nullable(text) AS bigint)
     ))))
  ) AS superseded
FROM semantic.candidate AS candidate
JOIN semantic.subject AS subject USING (route, subject_id)
JOIN core.partition AS home ON home.partition_no = candidate.route / 16 AND home.write_state = 'active'
LEFT JOIN semantic.record_lifecycle AS lifecycle USING (route, subject_id, candidate_id)
WHERE candidate.route = :route::integer AND candidate.subject_id = :subject_id::uuid
  AND candidate.slot_id = :slot_id::uuid AND candidate.candidate_id = ANY(:candidates::uuid[])
  AND candidate.relation;
