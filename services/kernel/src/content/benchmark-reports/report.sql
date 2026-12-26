INSERT INTO content.benchmark_report(route,id,owner_id,subject_id,public,evidence)
VALUES (:route::integer,:id::uuid,:owner::uuid,:subject::uuid,:public::boolean,:evidence::jsonb)
RETURNING id;
