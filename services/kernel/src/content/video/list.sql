SELECT s.id,s.route,s.owner_id,s.contributor_principal,s.subject_id,s.timeline_id,s.draft,s.revision,s.state,s.review,
  s.gallery_holder_type,s.gallery_purpose,
  s.reviewed_by,s.reviewed_at,s.reason,s.appeal,s.appealed,s.failure,s.plan,s.counts,s.digest,
  s.reserved_parts,s.confirmed_parts,s.verified_parts,s.reserved_bytes,s.confirmed_bytes,
  s.created_at,s.updated_at,s.expires_at
FROM content.video_submission s
JOIN core.partition p ON p.partition_no=(s.route >> 4) AND p.write_state='active'
WHERE s.deleted_at IS NULL AND s.id<:before_id::uuid AND s.state<>'erased';
