/* semantic.native-keyed:918:146 */
-- Each range ends at the last admitted raw key. A second revision, redirect
-- or active selection rejects the entire window, including a hidden sibling.
WITH input AS (
  SELECT :partition_no::integer AS home, :epoch::integer AS epoch, :bootstrap::uuid AS bootstrap,
         :route::integer AS first_route, :subject_id::uuid AS first_id, :digest::text AS release
), head AS MATERIALIZED (
  SELECT i.*, p.position AS command, h.position AS privacy, e.receipt
  FROM input i
  JOIN core.partition p ON p.partition_no=i.home AND p.epoch=i.epoch AND p.write_state='active'
  JOIN semantic.public_filter_privacy_head h ON h.partition_no=i.home AND h.owner_epoch=i.epoch AND NOT h.population_fenced
  JOIN semantic.public_filter_home_enrollment e ON (e.partition_no,e.bootstrap)=(i.home,i.bootstrap)
    AND e.owner_epoch=i.epoch AND e.source_position=h.position AND e.complete AND e.receipt IS NOT NULL
  WHERE i.first_route/16=i.home AND p.position>=e.creation_position
    AND EXISTS (SELECT FROM core.partition WHERE partition_no=0 AND write_state='active')
    AND (SELECT digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1)=i.release
), raw AS MATERIALIZED (
  SELECT b.* FROM head h CROSS JOIN LATERAL (
    SELECT s.route,s.subject_id,s.type,s.visibility,s.security_revision,s.current_release,s.projection_pending
    FROM semantic.subject s
    WHERE (s.route,s.subject_id)>=(h.first_route,h.first_id) AND s.route<(h.home+1)*16
    ORDER BY s.route,s.subject_id LIMIT (least(:take::integer,128)+1)
  ) b
), books AS MATERIALIZED (
  SELECT * FROM raw ORDER BY route,subject_id LIMIT least(:take::integer,128)
), span AS MATERIALIZED (
  SELECT h.*,z.route AS last_route,z.subject_id AS last_id
  FROM head h CROSS JOIN (SELECT route,subject_id FROM books ORDER BY route DESC,subject_id DESC LIMIT 1) z
  WHERE EXISTS (SELECT FROM books WHERE (route,subject_id)=(h.first_route,h.first_id))
    AND NOT EXISTS (SELECT FROM books WHERE type<>'schema:Book' OR visibility<>'visible'
      OR security_revision<>0 OR current_release<>h.release OR projection_pending
      OR get_byte(uuid_send(subject_id),6)>>4=8)
    AND NOT EXISTS (
      SELECT FROM semantic.search_selected s WHERE s.active
        AND (s.route,s.subject_id) BETWEEN (h.first_route,h.first_id) AND (z.route,z.subject_id)
    )
    AND NOT EXISTS (
      SELECT FROM semantic.redirect r
      WHERE (r.route,r.subject_id) BETWEEN (h.first_route,h.first_id) AND (z.route,z.subject_id)
    )
), selections AS MATERIALIZED (
  SELECT k.* FROM span s CROSS JOIN LATERAL (
    SELECT r.route,r.subject_id,r.ready
    FROM semantic.search_selection_state r
    WHERE (r.route,r.subject_id) BETWEEN (s.first_route,s.first_id) AND (s.last_route,s.last_id)
    ORDER BY r.route,r.subject_id LIMIT 129
  ) k
), revisions AS MATERIALIZED (
  SELECT k.* FROM span s CROSS JOIN LATERAL (
    SELECT r.route,r.subject_id,r.revision,r.kind,r.release
    FROM semantic.revision r
    WHERE (r.route,r.subject_id) BETWEEN (s.first_route,s.first_id) AND (s.last_route,s.last_id)
    ORDER BY r.route,r.subject_id,r.revision LIMIT 129
  ) k
), identities AS MATERIALIZED (
  SELECT k.* FROM span s CROSS JOIN LATERAL (
    SELECT m.route,m.original AS subject_id,m.terminal,m.epoch,m.source_revision,m.owner_epoch,
           m.control_partition,m.control_group,m.closure_state
    FROM semantic.identity_epoch_mapping m
    WHERE (m.route,m.original) BETWEEN (s.first_route,s.first_id) AND (s.last_route,s.last_id)
    ORDER BY m.route,m.original LIMIT 129
  ) k
), pending AS MATERIALIZED (
  -- The original projection also rejects an identity job in progress.
  -- Restrict grouped originals to a local self-mapping or no group.
  SELECT k.* FROM span s CROSS JOIN LATERAL (
    SELECT terminal FROM semantic.identity_epoch_group
    WHERE partition_no=s.home AND pending_job IS NOT NULL ORDER BY terminal LIMIT 129
  ) k
), prior AS MATERIALIZED (
  SELECT k.* FROM span s CROSS JOIN LATERAL (
    SELECT subject_id FROM semantic.public_filter_projection_build
    WHERE partition_no=s.home ORDER BY subject_id LIMIT 129
  ) k
)
SELECT b.route,b.subject_id::text AS id,s.receipt,s.command::text AS command,s.privacy::text AS privacy,
       (SELECT count(*) FROM raw)>:take::integer AS more, v.position IS NULL AS missing,
       coalesce(q.ready AND r.revision=1 AND r.kind='create' AND r.release=s.release
         AND m.terminal=b.subject_id AND m.epoch=1 AND m.source_revision=1 AND m.owner_epoch=s.epoch
         AND m.closure_state<>'withdrawn'
         AND ((m.control_partition IS NULL AND m.control_group IS NULL)
           OR (m.control_partition=s.home AND m.control_group=b.subject_id AND job.terminal IS NULL))
         AND (v.position IS NULL OR (v.route=b.route AND v.owner_epoch=s.epoch AND v.position<=s.privacy))
         AND prior.subject_id IS NULL,false) AS eligible
FROM span s CROSS JOIN books b
LEFT JOIN selections q ON (q.route,q.subject_id)=(b.route,b.subject_id)
LEFT JOIN revisions r ON (r.route,r.subject_id)=(b.route,b.subject_id)
LEFT JOIN identities m ON (m.route,m.subject_id)=(b.route,b.subject_id)
LEFT JOIN LATERAL (SELECT route,owner_epoch,position FROM semantic.public_filter_privacy_subject
  WHERE (partition_no,subject_id)=(s.home,b.subject_id) LIMIT 1) v ON true
LEFT JOIN pending job ON job.terminal=b.subject_id
LEFT JOIN prior ON prior.subject_id=b.subject_id
WHERE (SELECT count(*) FROM prior)<=128 AND (SELECT count(*) FROM pending)<=128
  AND (SELECT count(*) FROM revisions)=(SELECT count(*) FROM books)
ORDER BY b.route,b.subject_id;
