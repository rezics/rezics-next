SELECT content.read_charge_rule(:category::text,:account::nullable(uuid),:resource::nullable(uuid),:route::integer) AS item;
