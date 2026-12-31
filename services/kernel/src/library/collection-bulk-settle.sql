UPDATE library.bulk_target
SET state = :state::text,
    reason = :reason::nullable(text),
    resulting_member_id = :member_id::nullable(uuid),
    evidence = :evidence::nullable(jsonb)
WHERE route = :route::integer
  AND operation_id = :operation_id::uuid
  AND account_id = :account_id::uuid
  AND ordinal = :ordinal::bigint
  AND state IN ('pending', 'reconciling')
  AND evidence IS NULL;
