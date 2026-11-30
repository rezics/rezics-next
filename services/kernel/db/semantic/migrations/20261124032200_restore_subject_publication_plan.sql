-- migrate:up
-- An incremental installation can receive the receiver-page replacement after
-- the original plan migration. CREATE OR REPLACE drops its function-local
-- settings. Restore the point lookup contract after both migrations.
ALTER FUNCTION semantic.public_filter_published_coverage(text,text,uuid,uuid,text[])
  ROWS 1 SET plan_cache_mode=force_generic_plan SET join_collapse_limit=1 SET enable_seqscan=off;

-- migrate:down
-- Both preceding migrations already prescribe this state on a clean install.
SELECT 1;
