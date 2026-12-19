INSERT INTO content.benchmark_version(route,id,owner_id,subject_id,version,public,info,tasks)
VALUES (:route::integer,:id::uuid,:owner::uuid,:subject::uuid,:version::text,:public::boolean,:info::jsonb,:tasks::jsonb)
ON CONFLICT DO NOTHING RETURNING id;
