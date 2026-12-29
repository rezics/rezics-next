-- Order edits, incoming repository references and continuation invalidation under one scope lock.
INSERT INTO library.resource_head (route, account_id, generation)
VALUES (:route::integer, :account_id::uuid, gen_random_uuid())
ON CONFLICT (route, account_id) DO UPDATE SET generation = EXCLUDED.generation;
