-- Standalone autocommit only. The data read belongs to a later snapshot.
SELECT semantic.collection_change_lineage() AS lineage,
       semantic.collection_change_barrier()::text AS stamp;
