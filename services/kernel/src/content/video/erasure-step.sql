-- The account fence makes every role index a shrinking prefix. Native coverage
-- is needed before concluding that a role on another owner's package is absent.
SELECT placement.ready, NOT p.delivery_found AND (EXISTS (
  SELECT 1 FROM content.file_object WHERE owner_id=:account::uuid
) OR EXISTS (SELECT 1 FROM content.interactive_object WHERE owner_id=:account::uuid)) AS has_objects
FROM content.account_erasure_progress p
JOIN content.erasure_fence f USING (route,account_id)
JOIN access.erasure e USING (route,account_id)
JOIN access.account a USING (route,account_id)
CROSS JOIN core.partition_coverage placement
WHERE p.route=:route::integer AND p.account_id=:account::uuid
  AND p.phase='video' AND p.step=:step::text::bigint AND p.cursor IS NULL
  AND placement.singleton AND f.closed_at IS NOT NULL AND e.at=p.erased_at
  AND a.state='deleted' AND a.authn_fenced
  AND NOT EXISTS (
    SELECT 1 FROM access.erasure_acknowledgement ack
    WHERE ack.route=p.route AND ack.account_id=p.account_id AND ack.participant IN ('content','delivery')
  )
FOR SHARE OF f,e,a,placement FOR UPDATE OF p;
