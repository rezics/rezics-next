-- Only foreign Post homes need a locator. Native catalogues remain visible
-- while a same-route projection is pending and after it is acknowledged.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :account_id::uuid AS account_id,
    :after_at::timestamptz AS after_at, :after_id::uuid AS after_id, :limit::integer AS page_limit
), foreign_posts AS NOT MATERIALIZED (
  SELECT a.item_id,a.thread_id,a.created_at,i.after_at,i.after_id
  FROM content.author_item a CROSS JOIN input i
  WHERE a.route=i.route AND a.author_account_id=i.account_id
    AND a.item_kind='post' AND a.hosted_catalogue
    AND a.route<>get_byte(uuid_send(a.item_id),10)*256+get_byte(uuid_send(a.item_id),11)
), tied AS MATERIALIZED (
  SELECT item_id,thread_id,created_at FROM foreign_posts
  WHERE created_at=after_at AND item_id>after_id
  ORDER BY item_id LIMIT (SELECT page_limit FROM input)
), older AS (
  SELECT item_id,thread_id,created_at FROM foreign_posts
  WHERE created_at<after_at
  ORDER BY created_at DESC,item_id
  LIMIT ((SELECT page_limit FROM input)-(SELECT count(*) FROM tied))
)
SELECT item_id,thread_id,
  to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at
FROM (SELECT * FROM tied UNION ALL SELECT * FROM older) page
ORDER BY page.created_at DESC,item_id;
