WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :actor_id::uuid AS actor_id,
         :target_kind::text AS target_kind, :target_route::integer AS target_route,
         :target_id::uuid AS target_id, :kind::nullable(text) AS kind,
         :audience::text AS audience, :is_vote::nullable(boolean) AS is_vote, :like_only::boolean AS like_only, :at::timestamptz AS at
), occupied AS MATERIALIZED (
  -- The native actor key has two slots at most. Neither may be reassigned to another family.
  SELECT 1 FROM content.reaction slot JOIN input i
    ON slot.route=i.route AND slot.actor_account_id=i.actor_id AND slot.target_id=i.target_id
  WHERE i.kind IS NOT NULL AND slot.target_kind <> i.target_kind
  LIMIT 1
), changed AS (
  INSERT INTO content.reaction AS slot
    (route, actor_account_id, target_kind, target_route, target_id, kind, audience, updated_at)
  SELECT route, actor_id, target_kind, target_route, target_id, kind, audience, at FROM input
  WHERE kind IS NOT NULL AND NOT EXISTS (SELECT FROM occupied)
  ON CONFLICT (route, actor_account_id, target_id, is_vote) DO UPDATE
    SET kind = CASE WHEN :like_only::boolean AND slot.kind='love' THEN slot.kind ELSE EXCLUDED.kind END,
        audience = EXCLUDED.audience,
        updated_at = CASE WHEN :like_only::boolean AND slot.kind IN ('like','love')
                          THEN slot.updated_at ELSE EXCLUDED.updated_at END
    WHERE slot.target_kind = EXCLUDED.target_kind
      AND (slot.audience <> EXCLUDED.audience
        OR (slot.kind <> EXCLUDED.kind AND NOT (:like_only::boolean AND slot.kind='love')))
  RETURNING WITH (OLD AS previous) previous.kind AS previous_kind, slot.kind
), cleared AS (
  DELETE FROM content.reaction AS slot USING input i
  WHERE i.kind IS NULL AND slot.route=i.route AND slot.actor_account_id=i.actor_id AND slot.target_id=i.target_id
    AND slot.target_kind=i.target_kind
    AND slot.is_vote=COALESCE(i.is_vote, EXISTS(
      SELECT FROM content.reaction v WHERE v.route=i.route AND v.actor_account_id=i.actor_id
        AND v.target_id=i.target_id AND v.target_kind=i.target_kind AND v.is_vote
    ))
    AND (NOT i.like_only OR slot.kind IN ('like','love'))
  RETURNING slot.kind AS previous_kind, NULL::text AS kind
)
SELECT previous_kind, kind, false AS "targetConflict" FROM changed
UNION ALL SELECT previous_kind, kind, false FROM cleared
UNION ALL SELECT NULL::text, NULL::text, true FROM occupied;
