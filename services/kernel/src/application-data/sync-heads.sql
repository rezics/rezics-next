SELECT app, generation, change_no::text AS change_no
FROM application_data.namespace
WHERE route=:route AND account_id=:account_id AND app = ANY(:apps::text[]);
