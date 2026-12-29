SELECT p.id,p.revision,p.package_id,p.subject_id,p.timeline_id,p.context_id,p.realm_id,p.audience,
 p.featured,p.starts_at,p.ends_at,p.withdrawn_at
FROM jsonb_to_recordset(:targets::jsonb) AS r(subject_id uuid,id uuid,home integer)
JOIN core.partition h ON h.partition_no=r.home AND h.write_state='active' AND h.moved_to IS NULL
JOIN content.video_publication p ON p.subject_id=r.subject_id AND p.package_id=r.id
ORDER BY p.package_id,p.id DESC LIMIT 768;
