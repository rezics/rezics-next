INSERT INTO rating.merge_anchor (route, target_id, population_id, partition_no, position, event_seq, consumer)
VALUES (:route::integer, :target_id::uuid, :population_id::uuid, :partition_no::integer,
        :position::bigint, :event_seq::integer, 'rating_subject_merge_job')
ON CONFLICT DO NOTHING;
