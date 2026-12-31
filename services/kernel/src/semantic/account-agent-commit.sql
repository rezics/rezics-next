INSERT INTO semantic.erasure_source_commit
    (partition_no, transaction_id, epoch, position, agent_event, main_source_position, main_source_slot)
SELECT partition_no, :transaction_id::uuid, epoch, position + 1, true, :main_position::nullable(bigint),
       :main_slot::nullable(integer)
FROM core.partition WHERE partition_no = :partition_no::integer AND write_state = 'active';
