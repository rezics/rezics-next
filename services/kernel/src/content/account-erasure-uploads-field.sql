SELECT author_account_id,availability
FROM content.authored_field WHERE route=:route::integer AND id=:id::uuid LIMIT 1 FOR UPDATE;
