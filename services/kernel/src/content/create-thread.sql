INSERT INTO content.thread
  (interactive_pilot, route, thread_id, author_account_id, board_id, publication_place_id, kind,
   review_subject_id, discussion_subject_id, title, visibility, security_revision,
   recorded_transaction_id, first_post_id, created_at, availability, question, video_comment, published_at, published_by_delegate,
   classification_choices, publication_choices, publication_revision_id, publication_lineage, classification_revision)
VALUES
  (:interactive_pilot::boolean, :route::integer, :thread_id::uuid, :author_id::uuid, :board_id::uuid,
   :publication_place_id::uuid, :kind::text,
   :review_subject_id::nullable(uuid), :discussion_subject_id::nullable(uuid), :title::nullable(text), :visibility::text, 1, :transaction_id::uuid,
   :first_post_id::uuid, :at::timestamptz, 'available', :question::boolean, :video_comment::boolean,
   :published_at::nullable(timestamptz), :published_by_delegate::boolean, :choices::uuid[], :choices::uuid[], :publication_revision::nullable(uuid), :lineage::jsonb,
   CASE WHEN cardinality(:choices::uuid[]) > 0 THEN 1 ELSE 0 END);
