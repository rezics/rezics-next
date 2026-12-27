-- Finish the control reads before probing either lane. Release all grants
-- at the end of this standalone statement, before any data snapshot.
WITH installation AS MATERIALIZED (
  SELECT semantic.collection_change_lineage() AS lineage
)
SELECT lineage, CASE WHEN lineage IS NOT NULL THEN semantic.collection_change_barrier()::text END AS stamp
FROM installation;
