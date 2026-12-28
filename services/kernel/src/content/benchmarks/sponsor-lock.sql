SELECT account_id,day::text,state,max_input,max_output,input_pico_usd::text,output_pico_usd::text,
       maximum_pico_usd::text,operator_id,evidence_id,input_tokens,output_tokens,
       created_at <= statement_timestamp()-interval '5 minutes' AS reviewable
FROM content.benchmark_sponsor_call WHERE id=:id FOR UPDATE;
