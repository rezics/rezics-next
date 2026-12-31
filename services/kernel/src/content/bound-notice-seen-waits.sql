-- The checkout enforces the absolute request deadline. Also bound a server still waiting after disconnect.
WITH requested AS (SELECT :timeout_ms::integer AS ms, current_setting('statement_timeout') AS prior)
SELECT set_config('statement_timeout',
  CASE WHEN prior <> '0' AND prior::interval <= ms * interval '1 millisecond' THEN prior ELSE ms::text END,
  true) AS applied
FROM requested;
