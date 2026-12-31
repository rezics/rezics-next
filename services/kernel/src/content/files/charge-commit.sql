SELECT content.reprice_file_resource(:route::integer,:category::text,:resource::uuid,
                                     :revision::text::bigint,:batch::nullable(uuid));
