-- The Realm governance row is locked before this operation and receipt replay.
WITH input AS MATERIALIZED (
  SELECT :route::integer AS route, :realm::uuid AS realm_id, :book::uuid AS book_id,
         :property::text AS property, :concept::uuid AS concept_id, :decision::uuid AS decision_id,
         :endorsed::boolean AS endorsed, :expected::nullable(uuid) AS predecessor
), recorded AS (
  INSERT INTO community.realm_book_label_decision
    (route, realm_id, book_id, property, concept_id, decision_id, endorsed, predecessor,
     recorded_transaction_id, decided_at)
  SELECT i.*, :transaction_id::uuid, :at::timestamptz
  FROM input i
  LEFT JOIN community.realm_book_label_head h USING (route, realm_id, book_id, property, concept_id)
  WHERE h.decision_id IS NOT DISTINCT FROM i.predecessor AND i.endorsed <> COALESCE(h.endorsed, false)
  RETURNING route, realm_id, book_id, property, concept_id, decision_id, endorsed
)
INSERT INTO community.realm_book_label_head AS current
  (route, realm_id, book_id, property, concept_id, decision_id, endorsed)
SELECT * FROM recorded
ON CONFLICT (route, realm_id, book_id, property, concept_id) DO UPDATE
SET decision_id = EXCLUDED.decision_id, endorsed = EXCLUDED.endorsed
WHERE current.decision_id = (SELECT predecessor FROM input)
RETURNING decision_id;
