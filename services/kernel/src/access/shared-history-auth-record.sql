INSERT INTO access.auth_history_proof(route, account_id, phase, version, at, continuation_id, receipt_id)
VALUES (:route, :account_id::uuid, :phase, :version, :at::text::timestamptz,
        :continuation_id::nullable(uuid), :receipt_id::nullable(uuid))
ON CONFLICT DO NOTHING;
