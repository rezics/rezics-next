-- Seek for each identity separately. An unbounded number of versions may point
-- at one recording. A later invisible selection never unmasks an older file.
SELECT * FROM (
  SELECT p.* FROM unnest(:recordings::uuid[]) AS wanted(recording_id)
  CROSS JOIN LATERAL (
    SELECT s.id,s.owner_id,s.contributor_principal,s.recording_id,s.version_id,s.state,s.next_index,s.draft,s.details
    FROM content.music_submission s WHERE s.deleted_at IS NULL AND s.recording_id=wanted.recording_id AND s.state='published'
    ORDER BY s.id DESC LIMIT 1
  ) p
  UNION ALL
  SELECT p.* FROM unnest(:versions::uuid[]) AS wanted(version_id)
  CROSS JOIN LATERAL (
    SELECT s.id,s.owner_id,s.contributor_principal,s.recording_id,s.version_id,s.state,s.next_index,s.draft,s.details
    FROM content.music_submission s WHERE s.deleted_at IS NULL AND s.version_id=wanted.version_id AND s.state='published'
    LIMIT 1
  ) p
) matches;
