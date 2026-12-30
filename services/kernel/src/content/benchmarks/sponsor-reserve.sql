-- A revoked claim or an existing leg must never authorize a send.
INSERT INTO content.benchmark_sponsor_call
  (id,account_id,version_id,entry_id,release_id,leg,day,provider,model,output_type,
   max_input,max_output,input_pico_usd,output_pico_usd,maximum_pico_usd)
SELECT :id::uuid,e.author_id,e.version_id,e.id,:release::uuid,:leg::text,(statement_timestamp() AT TIME ZONE 'UTC')::date,
       :provider::text,:model::text,:output_type::text,:max_input::nullable(integer),:max_output::nullable(integer),
       :input_price::nullable(text)::bigint,:output_price::nullable(text)::bigint,:maximum::text::bigint
FROM content.benchmark_entry e JOIN content.benchmark_version v ON e.version_id=v.id
WHERE e.deleted_at IS NULL AND v.deleted_at IS NULL AND e.version_id=:version AND e.id=:entry AND e.author_id=:author
  AND v.route=:route AND v.owner_id=:owner AND e.state='running'
  AND e.started_at > statement_timestamp()-interval '5 minutes'
  AND :output_type::text=CASE WHEN :leg::text='judge' THEN 'text' ELSE v.info->>'outputType' END
  AND (:leg::text='target' OR EXISTS (
    SELECT 1 FROM content.benchmark_sponsor_call prior
    WHERE prior.version_id=e.version_id AND prior.entry_id=e.id AND prior.leg='target'
      AND prior.account_id=e.author_id AND prior.state='captured'
  ))
  AND CASE :leg::text
    WHEN 'target' THEN e.release_id=:release::uuid AND e.payload->'target'->>'provider'=:provider::text
    WHEN 'opponent' THEN e.opponent_id=:release::uuid AND e.payload->'opponent'->>'provider'=:provider::text
    WHEN 'judge' THEN v.info->>'mode'='rubric' AND v.info->'judge'->>'releaseId'=:release::uuid::text
                      AND v.info->'judge'->>'provider'=:provider::text
    ELSE false END
FOR UPDATE OF e
ON CONFLICT DO NOTHING
RETURNING day::text;
