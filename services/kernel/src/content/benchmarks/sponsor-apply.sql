UPDATE content.benchmark_sponsor_day SET
  held=held-1,released=released+:released::integer,
  input_tokens=input_tokens+:input::integer,output_tokens=output_tokens+:output::integer,
  held_pico_usd=held_pico_usd-:maximum::text::numeric,
  cost_pico_usd=cost_pico_usd+:cost::text::numeric
WHERE scope_id=:scope AND day=:day::text::date;
