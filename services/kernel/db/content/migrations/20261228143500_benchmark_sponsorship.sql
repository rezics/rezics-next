-- migrate:up
-- One operator and one private account row per UTC day. The operator funds every call.
CREATE TABLE content.benchmark_sponsor_day (
  scope_id uuid NOT NULL,
  day date NOT NULL,
  calls bigint NOT NULL,
  held bigint NOT NULL,
  released bigint NOT NULL DEFAULT 0,
  input_tokens bigint NOT NULL DEFAULT 0,
  output_tokens bigint NOT NULL DEFAULT 0,
  cost_pico_usd numeric(38,0) NOT NULL DEFAULT 0,
  held_pico_usd numeric(38,0) NOT NULL,
  PRIMARY KEY (scope_id, day),
  CHECK (held >= 0 AND released >= 0 AND calls >= held + released),
  CHECK (input_tokens >= 0 AND output_tokens >= 0 AND cost_pico_usd >= 0 AND held_pico_usd >= 0)
);

-- Retracting a result cannot undo a gateway charge. Keep the immutable per-leg
-- price and correlation ID independent of version and entry lifetime.
CREATE TABLE content.benchmark_sponsor_call (
  id uuid PRIMARY KEY,
  account_id uuid,
  version_id uuid,
  entry_id uuid,
  release_id uuid NOT NULL,
  leg text NOT NULL CHECK (leg IN ('target', 'opponent', 'judge')),
  day date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  provider text NOT NULL,
  model text NOT NULL,
  output_type text NOT NULL CHECK (output_type IN ('text','code','image','video')),
  max_input integer,
  max_output integer,
  input_pico_usd bigint,
  output_pico_usd bigint,
  maximum_pico_usd bigint NOT NULL CHECK (maximum_pico_usd BETWEEN 0 AND 1000000000000000000),
  state text NOT NULL DEFAULT 'held' CHECK (state IN ('held','captured','released')),
  input_tokens integer,
  output_tokens integer,
  cost_pico_usd numeric(38,0),
  settled_at timestamptz,
  operator_id uuid,
  evidence_id uuid UNIQUE,
  UNIQUE (version_id, entry_id, leg),
  CHECK (num_nonnulls(account_id, version_id, entry_id) IN (0,3)),
  CHECK (day = (created_at AT TIME ZONE 'UTC')::date),
  CHECK (length(provider) BETWEEN 1 AND 80 AND length(model) BETWEEN 1 AND 256),
  CHECK ((output_type IN ('text','code') AND num_nonnulls(max_input,max_output,input_pico_usd,output_pico_usd)=4
    AND max_input BETWEEN 1 AND 1048832 AND max_output BETWEEN 1 AND 4096
    AND input_pico_usd >= 0 AND output_pico_usd >= 0
    AND maximum_pico_usd = max_input*input_pico_usd + max_output*output_pico_usd)
    OR (output_type IN ('image','video') AND num_nonnulls(max_input,max_output,input_pico_usd,output_pico_usd)=0)),
  CHECK (operator_id IS NULL OR evidence_id IS NOT NULL),
  CHECK ((state='held' AND settled_at IS NULL AND evidence_id IS NULL AND cost_pico_usd IS NULL
                       AND input_tokens IS NULL AND output_tokens IS NULL)
    OR (state='released' AND settled_at IS NOT NULL AND cost_pico_usd IS NOT NULL AND cost_pico_usd=0
                        AND input_tokens IS NULL AND output_tokens IS NULL)
    OR (state='captured' AND settled_at IS NOT NULL AND cost_pico_usd IS NOT NULL
        AND ((max_input IS NULL AND input_tokens IS NULL AND output_tokens IS NULL AND cost_pico_usd=maximum_pico_usd)
          OR (max_input IS NOT NULL AND input_tokens IS NOT NULL AND output_tokens IS NOT NULL
              AND input_tokens >= 0 AND output_tokens >= 0
              AND (evidence_id IS NOT NULL OR (input_tokens <= max_input AND output_tokens <= max_output))
              AND cost_pico_usd = input_tokens::numeric*input_pico_usd + output_tokens::numeric*output_pico_usd))))
);
CREATE INDEX benchmark_sponsor_held ON content.benchmark_sponsor_call (id) WHERE state='held';
CREATE INDEX benchmark_sponsor_account ON content.benchmark_sponsor_call (account_id,id) WHERE account_id IS NOT NULL;
CREATE INDEX benchmark_sponsor_operator ON content.benchmark_sponsor_call (operator_id,id) WHERE operator_id IS NOT NULL;

-- migrate:down
DROP TABLE content.benchmark_sponsor_call;
DROP TABLE content.benchmark_sponsor_day;
