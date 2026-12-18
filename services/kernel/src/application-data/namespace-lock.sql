INSERT INTO application_data.namespace (route, account_id, app)
VALUES (:route, :account_id, :app)
ON CONFLICT (route, account_id, app) DO UPDATE SET app = EXCLUDED.app
RETURNING generation, change_no::text AS change_no, record_count, used_bytes;
