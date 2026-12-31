SELECT true AS visited FROM semantic.follows_step
WHERE scan_id = :scan_id::uuid AND context_id = :context_id::uuid AND root = :root::uuid AND vertex = :vertex::uuid;
