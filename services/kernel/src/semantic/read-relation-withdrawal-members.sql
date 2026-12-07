WITH requested AS NOT MATERIALIZED (
  SELECT :source_route::integer AS source_route, :source_subject::uuid AS source_subject,
    :candidate::uuid AS candidate, :inbound::boolean AS inbound,
    :after_key::text::bigint AS after_key, :after_route::integer AS after_route
)
SELECT member.route, member.erasure_key::text
FROM (
  (
    SELECT link.route, link.erasure_key
    FROM requested CROSS JOIN semantic.inbound_link AS link
    WHERE requested.inbound
      AND (link.source_subject_id, link.statement_id) = (requested.source_subject, requested.candidate)
      AND (link.erasure_key, link.route) > (requested.after_key, requested.after_route)
    ORDER BY link.erasure_key, link.route LIMIT 64
  )
  UNION ALL
  (
    SELECT link.route, link.erasure_key
    FROM requested CROSS JOIN semantic.outbound_link AS link
    WHERE NOT requested.inbound
      AND (link.route, link.subject_id, link.statement_id) =
          (requested.source_route, requested.source_subject, requested.candidate)
      AND link.erasure_key > requested.after_key
    ORDER BY link.erasure_key LIMIT 64
  )
) AS member
ORDER BY member.erasure_key, member.route;
