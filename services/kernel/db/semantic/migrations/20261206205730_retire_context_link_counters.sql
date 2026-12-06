-- migrate:up
DROP TABLE semantic.inbound_link_context_count, semantic.outbound_link_context_count;

-- migrate:down
DO $$ BEGIN RAISE EXCEPTION 'Context link counters require a projection rebuild'; END $$;
