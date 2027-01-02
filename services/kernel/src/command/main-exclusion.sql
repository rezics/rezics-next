-- Even receipt replay needs the original actor lock. A different actor's
-- stale stage can stop new preparations without withholding this receipt.
SELECT pg_try_advisory_xact_lock(hashtextextended('main-authority:' || :account_id::text, 0)) AS held;
