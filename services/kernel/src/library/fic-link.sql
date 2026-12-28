INSERT INTO library.fic_post (route, account_id, id, post_id)
SELECT :route::integer, :account_id::uuid, :id::uuid, key
FROM unnest(:post_ids::uuid[]) AS requested(key);
