SELECT core.register_trash(:route::integer,:owner_id::uuid,:kind::text,:id::text,
    :parent::nullable(text),:at::timestamptz,:episode::nullable(uuid)) AS deletion_id;
