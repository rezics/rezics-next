SELECT i.installation::text AS installation, i.restore_generation::text AS generation,
       CASE WHEN NOT core.work_history_guards() THEN 'sdk-observer-unavailable'
            WHEN p.partition_no = 0 AND i.gap IS NOT NULL THEN i.gap
            WHEN NOT i.source_origin AND (i.gap LIKE 'sdk-source-%' OR i.gap LIKE 'sdk-locator-%') THEN i.gap
            WHEN NOT i.source_origin THEN 'sdk-source-unverified'
            WHEN p.partition_no = 0 AND NOT h.origin THEN 'sdk-origin-unverified'
            WHEN p.partition_no = 0 AND h.missed THEN 'sdk-before-binding'
            WHEN h.restore_generation <> i.restore_generation OR d.restore_generation <> i.restore_generation
              THEN 'sdk-restored-generation'
            WHEN p.partition_no = 0 AND EXISTS (SELECT FROM core.work_history_sdk WHERE kind = 'coordinate')
              AND (EXISTS (SELECT FROM core.history_writer_type WHERE observed AND NOT approved)
                OR NOT EXISTS (SELECT FROM core.history_writer_policy policy
                                JOIN core.history_registry r ON r.singleton AND r.digest = policy.registry_digest
                                WHERE policy.singleton))
              THEN 'sdk-event-writer-unavailable'
            WHEN EXISTS (SELECT FROM core.work_history_unreceived u
                          WHERE u.partition_no = p.partition_no AND u.account_key = sha256(uuid_send(s.account_id)))
              THEN 'sdk-receiving-home-pending'
            WHEN p.partition_no = 0 AND EXISTS (SELECT FROM core.work_history_coordinate c
                                                WHERE c.account_key = sha256(uuid_send(s.account_id)))
              THEN 'sdk-coordinate-receipt-pending'
       END AS gap
FROM core.partition p
JOIN core.history_seal s ON s.partition_no = p.partition_no
JOIN access.erasure e ON e.route = s.account_route AND e.account_id = s.account_id
JOIN core.history_family_domain f ON f.singleton
JOIN core.work_history_installation i ON i.singleton
JOIN dbos.workflow_history_control h ON h.singleton AND h.installation = i.installation AND h.version = 1
JOIN dbos.workflow_writer_fence_domain d ON d.singleton
WHERE p.partition_no = :partition_no::integer AND p.epoch = :epoch::integer
  AND p.write_state = 'active' AND p.moved_to IS NULL
  AND s.account_route = :account_route::integer AND s.account_id = :account_id::uuid
  AND s.phase IN ('sealed', 'complete') AND s.barrier_id = s.account_id
  AND e.version = :version::integer AND e.at::text = :at::text
FOR SHARE OF p, s, e, f, i, h, d;
