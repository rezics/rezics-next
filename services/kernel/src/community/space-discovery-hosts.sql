-- Resolve every requested Space and its occupied Realm slot on the same native snapshot.
WITH instant AS NOT MATERIALIZED (SELECT :at::timestamptz AS at)
SELECT h.space_id, h.head_revision_id, h.lifecycle_version::text, revision.address,
       revision.title, revision.summary, slot.realm_id
FROM jsonb_to_recordset((:keys::text)::jsonb) AS wanted(route integer, id uuid)
CROSS JOIN instant
CROSS JOIN LATERAL (
  SELECT route, space_id, head_revision_id, lifecycle_version FROM community.space
  WHERE route = wanted.route AND space_id = wanted.id AND state = 'active' AND created_at <= instant.at
  LIMIT 1
) h
CROSS JOIN LATERAL (
  SELECT address, title, summary FROM community.space_revision
  WHERE route = h.route AND space_id = h.space_id AND revision_id = h.head_revision_id AND created_at <= instant.at
  LIMIT 1
) revision
LEFT JOIN LATERAL (
  SELECT realm_id FROM community.realm WHERE route = h.route AND space_id = h.space_id LIMIT 1
) slot ON true;
