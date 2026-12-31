SELECT pg_advisory_xact_lock(hashtextextended('content.notice-recipient:' || :recipient_id::uuid::text, 0));
