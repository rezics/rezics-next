SELECT s.id,s.route,s.owner_id,s.gallery_purpose,s.subject_id,s.timeline_id,s.draft,s.plan,p.epoch
FROM content.video_submission s
JOIN core.partition p ON p.partition_no=(s.route >> 4) AND p.write_state='active' AND p.moved_to IS NULL
WHERE s.deleted_at IS NULL AND s.id=ANY(:ids::uuid[]) AND s.state='ready' AND s.review='approved';
