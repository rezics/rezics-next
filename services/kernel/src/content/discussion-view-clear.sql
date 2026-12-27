DELETE FROM content.discussion_view_alert
WHERE route = :route::integer AND account_id = :owner::uuid AND view_id = :view_id::uuid;
