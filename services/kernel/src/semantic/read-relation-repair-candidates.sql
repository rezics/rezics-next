SELECT candidate.candidate_id::text,
  CASE
    WHEN NOT candidate.erasure_private AND subject.visibility = 'visible'
      AND COALESCE(lifecycle.state, 'active') = 'active' THEN 'available'
    WHEN candidate.erasure_private AND candidate.statement = '{}'::jsonb AND (
      EXISTS (
        -- Local retention commits the irreversible candidate fragment before shared History completes.
        SELECT FROM semantic.record_retention_key AS retention
        WHERE (retention.route, retention.kind, retention.owner_id, retention.record_id, retention.deleted_at) =
          (lifecycle.route, 'candidate', lifecycle.subject_id, lifecycle.candidate_id, lifecycle.deleted_at)
          AND lifecycle.revision = candidate.revision AND lifecycle.state IN ('deleted', 'purging', 'purged')
          AND NOT lifecycle.held
          AND (retention.fragment_store > 0 OR retention.fragment_key >= candidate.erasure_key)
      ) OR EXISTS (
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
  END AS state
FROM semantic.candidate AS candidate
JOIN semantic.subject AS subject USING (route, subject_id)
JOIN core.partition AS home ON home.partition_no = candidate.route / 16 AND home.write_state = 'active'
LEFT JOIN semantic.record_lifecycle AS lifecycle USING (route, subject_id, candidate_id)
WHERE candidate.route = :route::integer AND candidate.subject_id = :subject_id::uuid
  AND candidate.slot_id = :slot_id::uuid AND candidate.candidate_id = ANY(:candidates::uuid[])
  AND candidate.relation;
