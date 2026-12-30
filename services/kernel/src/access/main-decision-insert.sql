INSERT INTO access.main_authority_decision(partition_no, attempt_id, binding, outcome, pending_actor)
VALUES (:partition_no, :attempt_id, :binding, :outcome, :pending_actor::nullable(uuid))
ON CONFLICT (partition_no, attempt_id) DO NOTHING;
