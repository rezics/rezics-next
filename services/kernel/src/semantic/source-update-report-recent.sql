WITH recent AS MATERIALIZED (
  SELECT partition_no, id, evidence_url, source_modified_on, recorded_at
  FROM semantic.source_update_report
  WHERE route = :route::integer AND subject_id = :subject_id::uuid
  ORDER BY recorded_at DESC, id DESC
  LIMIT 20
)
SELECT r.id::text AS id, r.evidence_url AS "evidenceUrl", to_char(r.source_modified_on, 'YYYY-MM-DD') AS "sourceModifiedOn",
       to_char(r.recorded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "recordedAt"
FROM recent r
JOIN editorial.write_basis b ON b.partition_no = r.partition_no AND b.transaction_id = r.id
JOIN access.account a ON b.principal_kind = 'account' AND a.account_id = b.principal_id
  AND a.route = get_byte(uuid_send(b.principal_id), 10) * 256 + get_byte(uuid_send(b.principal_id), 11)
WHERE a.state = 'active' AND NOT a.authn_fenced
ORDER BY r.recorded_at DESC, r.id DESC;
