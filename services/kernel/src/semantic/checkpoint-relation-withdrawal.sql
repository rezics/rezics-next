WITH requested AS (
  SELECT :expected::nullable(jsonb) AS expected, :next::nullable(jsonb) AS next,
    :completed::nullable(uuid) AS completed, :receipt::nullable(jsonb) AS receipt
), advanced AS (
  UPDATE semantic.relation_publication AS publication
  SET withdrawal = requested.next,
      withdrawn_candidates = CASE WHEN requested.completed IS NULL THEN publication.withdrawn_candidates
        ELSE array_append(publication.withdrawn_candidates, requested.completed) END
  FROM requested
  WHERE publication.partition_no = :partition::integer AND publication.origin_epoch = :epoch::integer
    AND publication.origin_position = :position::text::bigint AND publication.publication_id = :publication_id::uuid
    AND publication.generation = :generation::integer AND publication.phase = :phase::text
    AND publication.phase IN ('armed', 'projected')
    AND publication.withdrawal IS NOT DISTINCT FROM requested.expected
    AND publication.withdrawn_candidates = :withdrawn::uuid[]
    AND (requested.receipt IS NULL OR EXISTS (
      SELECT FROM semantic.erasure_source_commit AS committed
      WHERE (committed.partition_no, committed.epoch, committed.position, committed.transaction_id) = (
        (requested.receipt ->> 'partition')::integer, (requested.receipt ->> 'epoch')::integer,
        (requested.receipt ->> 'position')::bigint, (requested.receipt ->> 'transaction_id')::uuid
      )
    ))
  RETURNING publication.partition_no, publication.origin_epoch, publication.origin_position, publication.generation
), acknowledged AS (
  INSERT INTO semantic.relation_publication_withdrawal_receipt (
    partition_no, origin_epoch, origin_position, generation, candidate_id, inbound, through_key, through_route, delivery_no,
    receiver_partition, receiver_epoch, receiver_position, receiver_transaction_id
  )
  SELECT advanced.partition_no, advanced.origin_epoch, advanced.origin_position, advanced.generation,
    (requested.expected ->> 'candidate')::uuid, (requested.expected ->> 'inbound')::boolean,
    (requested.expected #>> '{page,through,key}')::bigint, (requested.expected #>> '{page,through,route}')::integer,
    (requested.expected #>> '{page,next}')::integer,
    (requested.receipt ->> 'partition')::integer, (requested.receipt ->> 'epoch')::integer,
    (requested.receipt ->> 'position')::bigint, (requested.receipt ->> 'transaction_id')::uuid
  FROM advanced CROSS JOIN requested WHERE requested.receipt IS NOT NULL
)
SELECT generation FROM advanced;
