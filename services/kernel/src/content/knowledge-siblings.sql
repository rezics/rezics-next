-- Keep position numeric for indexed tuple comparisons. Reylo returns its exact decimal digits.
SELECT p.placement_id, p.document_id, p.parent_id, p.position
FROM content.knowledge_placement p
WHERE p.route=:route AND p.notebook_id=:notebook_id;
