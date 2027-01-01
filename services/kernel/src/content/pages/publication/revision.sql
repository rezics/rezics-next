SELECT revision_id,created_at,editor_id,title,summary,canonical_bytes,body_sha256,licence,subject_ids,
       comments_enabled,cover_url,byline,original_date,filing
FROM content.blog_revision
WHERE route=:route AND page_id=:page_id AND article_id=:article_id AND revision_id=:revision_id;
