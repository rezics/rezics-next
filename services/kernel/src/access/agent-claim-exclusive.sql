SELECT EXISTS (
  SELECT 1 FROM access.agent_claim
  WHERE route = :route::integer AND subject_id = :subject_id::uuid
    AND relationship = 'pen_name' AND ended_at IS NULL
) AS claimed;
