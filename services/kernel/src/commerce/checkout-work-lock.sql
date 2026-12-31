-- Serialize just the two short queue transitions. The subsequent statement
-- gets a fresh snapshot. No pool slot is held during provider or command calls.
SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended('commerce.checkout:' || :lane::text,0)) LIMIT 1;
