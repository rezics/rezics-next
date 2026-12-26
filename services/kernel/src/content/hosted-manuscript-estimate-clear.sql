DELETE FROM content.hosted_manuscript_estimate WHERE route=:route::integer AND catalogue_id=:catalogue_id::uuid;
