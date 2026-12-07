SELECT NOT EXISTS (
  SELECT FROM unnest(:subjects::uuid[]) AS expected(subject_id)
  WHERE (
    SELECT redirect.target FROM semantic.redirect
    WHERE redirect.route = get_byte(uuid_send(expected.subject_id), 10) * 256 + get_byte(uuid_send(expected.subject_id), 11)
      AND redirect.subject_id = expected.subject_id
    ORDER BY redirect.sequence DESC LIMIT 1
  ) IS NOT NULL OR EXISTS (
    SELECT FROM semantic.identity_epoch_group AS identity
    LEFT JOIN semantic.identity_epoch_prearm_bridge AS bridge
      ON (bridge.partition_no, bridge.generation) = (identity.partition_no, identity.generation)
    WHERE identity.partition_no = :receiver::integer AND identity.terminal = expected.subject_id
      AND (identity.pending_job IS NOT NULL OR bridge.job_id IS NOT NULL)
  )
) AS ready LIMIT 1;
