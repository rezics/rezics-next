SELECT pg_try_advisory_xact_lock_shared(hashtextextended('main-authority:' || :account_id::text, 0)) AS clear;
