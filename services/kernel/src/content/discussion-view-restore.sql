-- At most twenty live slots. Prefer the original slot, then the first free one.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :owner::uuid AS account_id, :view_id::uuid AS view_id,
         :expected::integer AS expected
), destination AS (
  SELECT candidate.slot AS slot
  FROM input i
  JOIN content.discussion_view v USING (route, account_id, view_id)
  CROSS JOIN generate_series(1,20) AS candidate(slot)
  WHERE v.trashed AND v.revision=i.expected AND v.revision<2147483647
    AND NOT EXISTS (
      SELECT FROM content.discussion_view taken
      WHERE taken.route=i.route AND taken.account_id=i.account_id AND NOT taken.trashed
        AND (taken.slot=candidate.slot OR taken.name=v.name)
    )
  ORDER BY (candidate.slot=v.slot) DESC, candidate.slot LIMIT 1
)
UPDATE content.discussion_view v
SET slot=destination.slot, trashed=false, revision=v.revision+1, enrolled_at=NULL
FROM destination CROSS JOIN input i
WHERE v.route=i.route AND v.account_id=i.account_id AND v.view_id=i.view_id
  AND v.trashed AND v.revision=i.expected
RETURNING v.revision;
