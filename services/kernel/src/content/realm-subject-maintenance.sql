SELECT generation::text AS generation,
       complete
       AND NOT EXISTS (
         SELECT 1 FROM core.history_event_consumer WHERE consumer = :consumer::text AND state = 'open'
       )
       AND NOT EXISTS (SELECT 1 FROM content.realm_subject_identity_work WHERE NOT complete) AS ready
FROM content.realm_subject_sweep_state
WHERE singleton;
