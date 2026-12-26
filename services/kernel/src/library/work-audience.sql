-- Count and select from the same disclosed population. A missing account, withdrawn
-- claim or closed Collections switch cannot supply either a row or a page boundary.
WITH meanings AS MATERIALIZED (
  SELECT * FROM unnest(:digests::text[], :profiles::text[], :states::text[], :roles::text[])
    AS m(digest, profile, state, activity)
), eligible AS MATERIALIZED (
  SELECT m.activity, e.account_id, e.state, m.digest, e.revision, e.incarnation_id,
         a.handle, a.discovery_revision, h.epoch, link.subject_id AS target,
         COALESCE(
           CASE WHEN direct.state = 'unfollowed' AND direct.reason = 'explicit' THEN false
                ELSE (direct.state = 'following' AND direct.target_account_kind = 'actor')
                  OR (original.state = 'following' AND original.target_account_kind = 'actor')
           END, false
         ) AS followed
  FROM library.entry e
  JOIN meanings m ON m.digest = e.library_profile_pin->>'releaseDigest'
    AND m.profile = e.library_profile_pin->>'profileId' AND m.state = e.state
  JOIN access.account a ON (a.route, a.account_id) = (e.route, e.account_id)
  JOIN core.partition h ON h.partition_no = a.route / 16
    AND h.write_state = 'active' AND h.moved_to IS NULL
  JOIN access.handle_claim c ON c.normalized_handle = a.handle AND c.account_id = a.account_id
    AND c.route = get_byte(sha256(convert_to(a.handle, 'UTF8')), 0) * 256
                + get_byte(sha256(convert_to(a.handle, 'UTF8')), 1)
    AND c.state = 'active'
  JOIN core.partition ch ON ch.partition_no = c.route / 16
    AND ch.write_state = 'active' AND ch.moved_to IS NULL
  LEFT JOIN semantic.account_agent_subject link ON link.account_id = a.account_id
    AND link.account_route = a.route AND link.verified = a.agent_verified
    AND (NOT link.verified OR (link.subject_id = a.agent_subject_id
                             AND link.receipt_id = a.agent_verification_receipt_id::text))
  LEFT JOIN library.follow direct ON direct.route = :viewer_route::nullable(integer)
    AND direct.account_id = :viewer_id::nullable(uuid) AND direct.target_type = 'subject'
    AND direct.target_id = link.subject_id AND direct.account_id <> e.account_id
  LEFT JOIN library.follow original ON original.route = :viewer_route::nullable(integer)
    AND original.account_id = :viewer_id::nullable(uuid) AND original.target_type = 'subject'
    AND original.target_id = link.agent_id AND original.account_id <> e.account_id
  WHERE e.subject_id = :subject_id::uuid AND e.audience = 'public'
    AND e.library_profile_pin->>'provenance' = 'profile'
    AND e.library_profile_pin->>'acceptingType' = :work_type::text
    AND a.kind = 'actor' AND a.operator_account_id IS NULL
    AND a.state = 'active' AND NOT a.authn_fenced AND a.public_views->'collections' = 'true'::jsonb
), totals AS (
  SELECT activity, count(*)::text AS total FROM eligible GROUP BY activity
)
SELECT t.activity, t.total, p.account_id AS "accountId", p.state, p.digest,
       p.revision, p.incarnation_id AS "incarnationId", p.handle, p.discovery_revision AS "accountRevision",
       p.epoch, p.target, p.followed
FROM totals t
LEFT JOIN LATERAL (
  SELECT * FROM eligible e
  WHERE e.activity = t.activity AND e.account_id > :after_id::uuid
    AND (NOT :following_only::boolean OR e.followed)
  ORDER BY (:preview::boolean AND e.followed) DESC, e.account_id
  LIMIT :take::integer
) p ON true
ORDER BY t.activity, (:preview::boolean AND p.followed) DESC, p.account_id;
