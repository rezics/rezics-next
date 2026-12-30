-- Lock the head before deciding whether the published contribution survives.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :owner_id::uuid AS owner_id,
         :revision_id::uuid AS revision_id, :account_id::uuid AS account_id
), owner AS MATERIALIZED (
  SELECT o.head_revision_id, o.head_revision_id = i.revision_id AND o.state = 'active'
    AND o.visibility = 'public' AND o.discoverability = 'listed' AS published
  FROM community.realm o CROSS JOIN input i
  WHERE o.route = i.route AND o.realm_id = i.owner_id
  FOR UPDATE OF o
), creator AS (
  UPDATE community.realm h SET creator = NULL FROM owner CROSS JOIN input i
  WHERE h.route = i.route AND h.realm_id = i.owner_id AND h.creator = i.account_id
  RETURNING h.realm_id
)
UPDATE community.realm_revision r
SET author = NULL,
    title = CASE WHEN owner.published THEN r.title
                 WHEN r.revision_id = owner.head_revision_id THEN 'Deleted Realm' ELSE '' END,
    summary = CASE WHEN owner.published THEN r.summary ELSE '' END,
    public_description = CASE WHEN owner.published THEN r.public_description ELSE '' END
FROM owner CROSS JOIN input i
WHERE r.route = i.route AND r.revision_id = i.revision_id
  AND r.realm_id = i.owner_id AND r.author = i.account_id
RETURNING r.revision_id;
