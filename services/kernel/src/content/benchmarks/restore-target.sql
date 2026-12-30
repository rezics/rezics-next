WITH target AS NOT MATERIALIZED (
 SELECT :id::uuid AS id,:owner::uuid AS owner_id,:route::integer AS route,:parent::nullable(uuid) AS parent
)
SELECT v.owner_id,v.info,v.tasks,e.release_id,e.opponent_id
FROM target t JOIN content.benchmark_version v ON v.route=t.route AND v.id=COALESCE(t.parent,t.id)
LEFT JOIN content.benchmark_entry e ON e.version_id=v.id AND e.id=t.id AND e.author_id=t.owner_id
WHERE (t.parent IS NULL AND v.owner_id=t.owner_id AND v.deleted_at IS NOT NULL)
   OR (t.parent IS NOT NULL AND v.deleted_at IS NULL AND e.deleted_at IS NOT NULL AND (v.public OR v.owner_id=t.owner_id));
