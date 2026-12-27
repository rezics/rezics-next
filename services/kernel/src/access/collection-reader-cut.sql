-- unbound: one routed account, its membership and erasure keys, and its derived Core partition and home generation.
-- Require the ordinary private Subject viewer even for an empty or entirely denied slice.
-- Bind placement and restore generation. Operational progress moves the partition position,
-- and unrelated grants bump the home-wide counter. The recipient frontier covers denials.
SELECT COALESCE(NULLIF(:at::text, '')::timestamptz, transaction_timestamp())::text AS at,
       EXISTS (SELECT FROM access.membership_inverse m
               WHERE m.route = :route::integer AND m.account_id = :account_id::uuid) AS "hasGroups",
       (SELECT jsonb_build_array(p.epoch, c.generation, a.operator_relation_version)::text
        FROM access.account a
        JOIN core.partition p ON p.partition_no = :partition_no::integer
        JOIN core.publication_authority_epoch c ON c.home_no = p.partition_no
        WHERE a.route = :route::integer AND a.account_id = :account_id::uuid
          AND p.write_state = 'active' AND p.moved_to IS NULL
          AND a.kind = 'actor' AND a.state = 'active' AND NOT a.authn_fenced
          AND a.minimum_authn_epoch = :floor::bigint AND a.transaction_id = :account_version::uuid
          AND a.operator_account_id IS NULL AND a.membership_inverse_complete
          AND NOT EXISTS (SELECT FROM access.erasure e
                          WHERE e.route = a.route AND e.account_id = a.account_id)) AS viewer
LIMIT 1;
