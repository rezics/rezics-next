UPDATE content.benchmark_sponsor_call SET
  state=:state::text,input_tokens=:input::nullable(integer),output_tokens=:output::nullable(integer),
  cost_pico_usd=:cost::text::numeric,settled_at=statement_timestamp(),
  operator_id=:operator::nullable(uuid),evidence_id=:evidence::nullable(uuid)
WHERE id=:id AND state='held';
