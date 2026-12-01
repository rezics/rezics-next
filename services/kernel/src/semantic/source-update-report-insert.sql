INSERT INTO semantic.source_update_report (route, subject_id, id, evidence_url, source_modified_on, recorded_at)
VALUES (:route::integer, :subject_id::uuid, :id::uuid, :evidence_url::text, :source_modified_on::date,
        :recorded_at::timestamptz);
