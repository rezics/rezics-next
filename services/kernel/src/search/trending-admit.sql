INSERT INTO search.trending_withdrawal(source_id)
VALUES (:source_id::uuid)
ON CONFLICT DO NOTHING;
