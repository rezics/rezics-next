-- Under the work lock, disjoint featured intervals need only a predecessor and a successor.
WITH neighbors AS (
 (SELECT id,starts_at,ends_at FROM content.video_publication
  WHERE subject_id=:subject::uuid AND context_id=:context::uuid
    AND COALESCE(realm_id,'00000000-0000-0000-0000-000000000000'::uuid)=:realm::uuid
    AND audience=:audience::text AND featured AND withdrawn_at IS NULL
    AND starts_at<=:starts::text::timestamptz
  ORDER BY starts_at DESC LIMIT 1)
 UNION ALL
 (SELECT id,starts_at,ends_at FROM content.video_publication
  WHERE subject_id=:subject AND context_id=:context
    AND COALESCE(realm_id,'00000000-0000-0000-0000-000000000000'::uuid)=:realm
    AND audience=:audience AND featured AND withdrawn_at IS NULL
    AND starts_at>:starts::text::timestamptz
  ORDER BY starts_at LIMIT 1)
)
SELECT id FROM neighbors WHERE (ends_at IS NULL OR ends_at>:starts::text::timestamptz)
 AND starts_at<COALESCE(:ends::nullable(text)::timestamptz,'infinity'::timestamptz);
