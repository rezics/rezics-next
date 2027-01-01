INSERT INTO content.page_team (route,page_id,account_id,role)
SELECT :route::integer,:page::uuid,account_id,role FROM unnest(:ids::uuid[], :roles::text[]) granted(account_id,role);
