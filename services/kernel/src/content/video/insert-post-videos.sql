INSERT INTO content.post_video (route, thread_id, post_id, revision_id, node_key, ordinal, citation, concealed)
SELECT :route::integer, :thread_id::uuid, :post_id::uuid, :revision_id::uuid,
       n.node_key, n.ordinal, n.citation, n.concealed
FROM jsonb_to_recordset(:nodes::jsonb) AS n(node_key text, ordinal integer, citation jsonb, concealed boolean);
