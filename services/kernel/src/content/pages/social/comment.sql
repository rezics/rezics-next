INSERT INTO content.blog_comment (route, page_id, article_id, comment_id, author_id, parent_id, body, created_at)
VALUES (:route::integer, :page::uuid, :article::uuid, :comment::uuid, :author::uuid,
        :parent::nullable(uuid), :body::text, :instant::timestamptz);
