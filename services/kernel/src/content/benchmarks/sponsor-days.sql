SELECT day::text,calls::text,held::text,released::text,
       input_tokens::text AS "inputTokens",output_tokens::text AS "outputTokens",
       cost_pico_usd::text AS "costPicoUsd",held_pico_usd::text AS "heldPicoUsd"
FROM content.benchmark_sponsor_day d
WHERE scope_id=:scope AND day < coalesce(:before::nullable(text)::date,'infinity'::date)
ORDER BY d.day DESC LIMIT 31;
