INSERT INTO commerce.erasure_progress (route, account_id, had_data)
VALUES (:route::integer, :account_id::uuid, :had_data::boolean)
ON CONFLICT (route, account_id) DO UPDATE SET had_data = true
WHERE EXCLUDED.had_data AND NOT commerce.erasure_progress.had_data
  AND commerce.erasure_progress.phase NOT IN ('none', 'erased');
