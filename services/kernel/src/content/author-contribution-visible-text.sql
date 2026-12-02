SELECT to_tsvector('simple'::regconfig, :text::text)
       @@ plainto_tsquery('simple'::regconfig, :query::text) AS matches;
