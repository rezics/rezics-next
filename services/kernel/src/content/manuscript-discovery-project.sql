-- Every decision ID is single-use. A retirement wins in either delivery order.
WITH changed AS (
INSERT INTO content.manuscript_discovery_candidate AS old(route,decision_id,catalogue_id,title_key)
VALUES (:route::integer,:decision_id::uuid,:catalogue_id::nullable(uuid),:title_key::nullable(bytea))
ON CONFLICT (route,decision_id) DO UPDATE SET catalogue_id=NULL,title_key=NULL
WHERE old.title_key IS NOT NULL AND EXCLUDED.title_key IS NULL
RETURNING decision_id
)
SELECT * FROM changed LIMIT 1;
