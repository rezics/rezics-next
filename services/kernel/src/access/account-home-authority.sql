SELECT p.epoch, p.node, p.write_state AS "writeState", p.moved_to AS "movedTo",
       coalesce(a.kind = 'actor' AND a.state = 'active' AND NOT a.authn_fenced
                AND a.minimum_authn_epoch <= :authn_epoch::bigint, false) AS allowed
FROM core.partition p
LEFT JOIN access.account a ON p.write_state = 'active' AND p.moved_to IS NULL
  AND a.route = :route::integer AND a.account_id = :account_id::uuid
WHERE p.partition_no = :partition_no::integer;
