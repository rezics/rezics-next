-- unbound: one Global exact package insert or increment. A metadata mismatch returns no row.
INSERT INTO launcher.package AS p (id, kind, publisher, title, title_key, summary, subject_id, live_count, repository, repository_id)
VALUES (:id, :kind, :publisher, :title, :title_key, :summary, :subject_id::nullable(uuid), 1, :repository::nullable(text), :repository_id::nullable(bigint))
ON CONFLICT (id) DO UPDATE SET live_count = p.live_count + 1
WHERE (p.kind, p.publisher, p.title, p.summary, p.subject_id, p.repository, p.repository_id) IS NOT DISTINCT FROM
      (EXCLUDED.kind, EXCLUDED.publisher, EXCLUDED.title, EXCLUDED.summary, EXCLUDED.subject_id, EXCLUDED.repository, EXCLUDED.repository_id)
RETURNING id;
