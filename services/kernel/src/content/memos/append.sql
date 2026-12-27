INSERT INTO content.knowledge_memo_revision
    (route, memo_id, revision_id, created_at, canonical_bytes, body_sha256, excerpt, subject_ids)
VALUES (:route::integer, :memo::uuid, :revision::uuid, :at::text::timestamptz, :body::bytea,
        :digest::bytea, :excerpt::text, :subjects::uuid[]);
