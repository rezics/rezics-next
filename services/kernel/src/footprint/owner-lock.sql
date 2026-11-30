SELECT pg_advisory_xact_lock(hashtextextended('footprint:' || $1::uuid::text, 0));
