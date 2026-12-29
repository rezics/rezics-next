SELECT EXISTS (
  SELECT 1 FROM access.agent_verification_request
  WHERE route = 0 AND catalogue_subject_id = :subject_id::uuid
    AND relationship = 'self' AND state = 'approving'
) AS pending;
