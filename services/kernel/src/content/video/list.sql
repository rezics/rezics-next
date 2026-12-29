SELECT s.id,s.route,s.owner_id,s.subject_id,s.timeline_id,s.draft,s.revision,s.state,s.review,s.suspended,
  s.reviewed_by,s.reviewed_at,s.reason,s.appeal,s.appealed,s.failure,s.plan,s.counts,s.digest,
  s.reserved_parts,s.confirmed_parts,s.verified_parts,s.reserved_bytes,s.confirmed_bytes,
  s.created_at,s.updated_at,s.expires_at,
  COALESCE(w.suspended,false) AS work_suspended,COALESCE(w.revision,0) AS work_revision
FROM content.video_submission s
LEFT JOIN content.video_work_policy w ON w.subject_id=s.subject_id
JOIN core.partition p ON p.partition_no=(s.route >> 4) AND p.write_state='active'
WHERE s.id<:before_id::uuid AND s.state<>'erased';
