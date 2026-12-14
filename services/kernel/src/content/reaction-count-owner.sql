-- A target cannot move between the activity check and the aggregate commit.
SELECT write_state FROM core.partition
WHERE partition_no = :partition_no::integer
FOR SHARE;
