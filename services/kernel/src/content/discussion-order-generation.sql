-- Resolve only the indexed owners included in this selection.
WITH owners AS MATERIALIZED (
  SELECT k.route, k.kind, k.id,
         CASE WHEN k.kind = 'realm' THEN (
           SELECT p.board_id FROM content.publication_policy AS p
           WHERE p.route = k.route AND p.realm_id = k.id AND p.purpose = 'discussion'
         ) ELSE k.id END AS owner_id,
         CASE WHEN k.kind = 'subject' THEN 'subject' ELSE 'board' END AS owner_kind
  FROM jsonb_to_recordset(:keys::jsonb) AS k(route integer, kind text, id uuid)
)
SELECT o.owner_id, (
  SELECT g.generation FROM content.discussion_order_generation AS g
  WHERE g.route = o.route AND g.owner_kind = o.owner_kind AND g.owner_id = o.owner_id
) AS generation
FROM owners AS o
ORDER BY o.kind, o.id;
