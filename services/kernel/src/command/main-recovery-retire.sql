-- unbound: one local admission row owned by this worker run.
DELETE FROM access.main_recovery WHERE partition_no = 0 AND worker_run = :worker_run::uuid;
