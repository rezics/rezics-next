WITH created AS (
  INSERT INTO content.page
    (route,page_id,owner_id,version_id,publication_version_id,settings,theme,created_at,updated_at)
  VALUES (:route::integer,:page::uuid,:owner::uuid,:version::uuid,:version::uuid,
          :settings::jsonb,:theme::jsonb,:at::text::timestamptz,:at::text::timestamptz)
  RETURNING route,page_id,owner_id
)
INSERT INTO content.page_team (route,page_id,account_id,role)
SELECT route,page_id,owner_id,'owner' FROM created;
