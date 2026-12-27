-- The empty ticket string reserves a previously unsent destination. A real
-- ticket can only settle an intent retained in an earlier transaction.
UPDATE semantic.identity_scope_forward AS f
SET directory_home=p.home, directory_generation=p.generation, directory_group=p.terminal,
    ticket=nullif(p.receipt,'')::jsonb
FROM unnest(:originals::uuid[], :homes::integer[], :generations::uuid[], :terminals::uuid[], :receipts::text[])
  AS p(original,home,generation,terminal,receipt)
WHERE f.partition_no=:partition_no AND f.source_key=:source_key AND f.scope_id=:scope_id
  AND f.registration=:registration AND f.dependency=p.original::text AND f.original=p.original
  AND f.dependency_home IS NULL AND f.ticket IS NULL AND f.sending_known AND NOT f.directory_reroute
  AND ((p.receipt='' AND f.directory_home IS NULL) OR
       (p.receipt<>'' AND (f.directory_home,f.directory_generation,f.directory_group)=(p.home,p.generation,p.terminal)))
RETURNING f.original
