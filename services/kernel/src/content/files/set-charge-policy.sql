SELECT content.set_charge_rule(:category::text,:account::nullable(uuid),:resource::nullable(uuid),:route::integer,
  :expected::text,:effective::text,:inherited::text,NULLIF(:settings::nullable(jsonb),'null'::jsonb));
