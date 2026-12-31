SELECT l.collection_id FROM library.logical_everything_source l
WHERE (l.route,l.account_id)=(:route::integer,:account_id::uuid)
  AND EXISTS (SELECT 1 FROM library.owner_member_support m
    WHERE (m.route,m.account_id)=(l.route,l.account_id))
  AND NOT EXISTS (SELECT 1 FROM library.owner_index_pin p
    WHERE (p.route,p.account_id)=(l.route,l.account_id) AND NOT p.meaning_ready)
  AND NOT EXISTS (SELECT 1 FROM library.builtin_collection_reference r
    WHERE (r.route,r.collection_id)=(l.route,l.collection_id))
LIMIT 1;
