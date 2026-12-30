SELECT COALESCE((SELECT seq FROM content.drive_clock WHERE owner_id=:owner::uuid),0)::text AS seq;
