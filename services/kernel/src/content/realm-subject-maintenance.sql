-- A committed source can precede even the first consumer receipt. Check
-- placement and the native pending range in the same snapshot as the sweep.
SELECT sweep.generation::text || '/' || topology.generation::text AS generation,
       sweep.complete AND topology.ready AS populated,
       sweep.complete AND topology.ready
       AND NOT EXISTS (
         SELECT 1 FROM core.history_event_consumer WHERE consumer = :consumer::text AND state = 'open'
       )
       AND NOT EXISTS (SELECT 1 FROM content.realm_subject_identity_work WHERE NOT complete)
       AND NOT EXISTS (
         SELECT 1 FROM content.realm_subject_pending WHERE realm_id = :realm_id::uuid
       ) AS ready
FROM content.realm_subject_sweep_state sweep CROSS JOIN core.partition_coverage topology
WHERE sweep.singleton AND topology.singleton LIMIT 1;
