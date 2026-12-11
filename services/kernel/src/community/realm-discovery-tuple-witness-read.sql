-- Compare the exact current Realm revision with the stored witness.
WITH requested AS MATERIALIZED (
  SELECT k.route, k.id FROM jsonb_to_recordset((:keys::text)::jsonb) AS k(route integer, id uuid)
)
SELECT h.route, h.realm_id, h.head_revision_id::text AS current_realm_revision,
       w.witness_generation::text, w.realm_revision::text,
       w.producer_generation, w.producer_epoch::text, w.source_position::text, w.tuple_count, w.state
FROM requested k
JOIN community.realm h ON h.route = k.route AND h.realm_id = k.id
JOIN community.realm_revision r
  ON r.route = h.route AND r.realm_id = h.realm_id AND r.revision_id = h.head_revision_id
LEFT JOIN community.realm_discovery_tuple_witness w ON w.route = h.route AND w.realm_id = h.realm_id;
