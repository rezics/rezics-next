SELECT core.consume_trash(:route::integer,:owner_id::uuid,:kind::text,:id::text,
    :episode::nullable(uuid),:at::timestamptz) AS consumed;
