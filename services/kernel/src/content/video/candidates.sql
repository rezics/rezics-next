SELECT s.id,s.route,s.owner_id,s.subject_id,s.timeline_id,s.draft,s.revision,s.state,s.review,s.suspended,s.plan
FROM content.video_submission s
JOIN core.partition p ON p.partition_no=(s.route >> 4) AND p.write_state='active'
WHERE s.id=ANY(:ids::uuid[]) AND s.state='ready' AND s.review='approved' AND NOT s.suspended;
