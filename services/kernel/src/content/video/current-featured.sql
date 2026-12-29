-- Each audience has disjoint featured intervals. Only the most recent
-- start at or before the current time can cover that point.
SELECT p.id,p.revision,p.package_id,p.subject_id,p.timeline_id,p.context_id,p.realm_id,p.audience,
       p.featured,p.starts_at,p.ends_at,p.withdrawn_at
FROM (VALUES ('public'::text), ('members'::text)) AS scope(audience)
CROSS JOIN LATERAL (
  SELECT id,revision,package_id,subject_id,timeline_id,context_id,realm_id,audience,
         featured,starts_at,ends_at,withdrawn_at
  FROM content.video_publication
  WHERE subject_id=:subject::uuid AND context_id=:context::uuid
    AND COALESCE(realm_id,'00000000-0000-0000-0000-000000000000'::uuid)=:realm::uuid
    AND audience=scope.audience AND featured AND withdrawn_at IS NULL
    AND starts_at<=:at::text::timestamptz
  ORDER BY starts_at DESC LIMIT 1
) p
WHERE p.ends_at IS NULL OR p.ends_at>:at::text::timestamptz
ORDER BY p.id DESC;
