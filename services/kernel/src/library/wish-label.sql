-- Match the personal_label_live_purpose partial index with the same bounded
-- owner key pattern as the label read. The index permits one live target.
WITH input AS MATERIALIZED (
  SELECT :route::integer AS route, :account_id::uuid AS account_id, 'wishlist'::text AS purpose
)
SELECT point.id, point.name, point.revision
FROM input
CROSS JOIN LATERAL (
  SELECT label.label_id AS id, label.normalized_name AS name, label.revision
  FROM library.personal_label AS label
  WHERE label.deleted_at IS NULL AND label.purpose IS NOT NULL
    AND ROW(label.route, label.account_id, label.purpose)
          >= ROW(input.route, input.account_id, input.purpose)
    AND ROW(label.route, label.account_id, label.purpose)
          <= ROW(input.route, input.account_id, input.purpose)
    AND label.route = input.route
    AND label.account_id = input.account_id
    AND label.purpose = input.purpose
  ORDER BY label.route, label.account_id, label.purpose
  OFFSET 0
) AS point;
