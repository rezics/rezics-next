INSERT INTO content.benchmark_response(version_id,target_id,task,account_id,value)
VALUES (:version::uuid,:target::uuid,:task::integer,:account::uuid,:value::integer)
ON CONFLICT DO NOTHING RETURNING target_id;
