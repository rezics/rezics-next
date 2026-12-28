SELECT pg_advisory_xact_lock(hashtextextended(jsonb_build_array('inference.reserve', :book::text, :account::uuid)::text, 0));
