-- PREPARE and the relation armer both commit under the receiving partition's command fence.
SELECT 1 AS pending
FROM semantic.identity_epoch_admission_handoff AS handoff
CROSS JOIN LATERAL jsonb_to_recordset(handoff.inputs) AS input(terminal uuid)
CROSS JOIN LATERAL (
  SELECT coverage.property
  FROM semantic.relation_receiver_coverage AS coverage
  WHERE coverage.pending AND coverage.route =
    get_byte(uuid_send(input.terminal), 10) * 256 + get_byte(uuid_send(input.terminal), 11)
    AND coverage.subject_id=input.terminal
  ORDER BY coverage.inbound, coverage.property LIMIT 1
) AS waiting
WHERE handoff.partition_no=$1::integer AND handoff.job_id=$2::uuid
LIMIT 1;
