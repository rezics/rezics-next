INSERT INTO content.video_quota(owner_id,reserved_bytes) VALUES (:owner::uuid,:amount::integer)
ON CONFLICT (owner_id) DO UPDATE SET reserved_bytes=content.video_quota.reserved_bytes+EXCLUDED.reserved_bytes
WHERE content.video_quota.reserved_bytes+EXCLUDED.reserved_bytes<=549755813888 RETURNING owner_id;
