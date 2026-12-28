SELECT id,release_id AS "releaseId",account_id AS "accountId",day::text,created_at,provider,model,output_type AS "outputType",leg,
       max_input AS "maxInput",max_output AS "maxOutput",input_pico_usd::text AS "inputPicoUsd",
       output_pico_usd::text AS "outputPicoUsd",maximum_pico_usd::text AS "maximumPicoUsd"
FROM content.benchmark_sponsor_call
WHERE state='held' AND id > coalesce(:after::nullable(uuid),'00000000-0000-0000-0000-000000000000'::uuid)
ORDER BY id LIMIT 21;
