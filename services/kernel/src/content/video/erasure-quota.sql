DELETE FROM content.video_quota WHERE owner_id=:account::uuid RETURNING owner_id;
