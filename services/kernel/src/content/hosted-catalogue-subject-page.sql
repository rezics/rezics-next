-- Seek each Subject-home index before merging. A Thread can be present in
-- both indexes. Its projected association also admits anchors on replies.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :subject_id::uuid AS subject_id,
         :after_id::uuid AS after_id, :after_kind::integer AS after_kind,
         :limit::integer AS page_limit
), sources AS (
  (SELECT h.catalogue_id AS source_id, 0 AS source_kind, false AS via_thread
   FROM input i JOIN content.hosted_catalogue_subject h ON h.route=i.route AND h.subject_id=i.subject_id
   WHERE h.active AND h.catalogue_id >= i.after_id AND (h.catalogue_id,0) >= (i.after_id,i.after_kind)
   ORDER BY h.catalogue_id LIMIT (SELECT page_limit FROM input))
  UNION ALL
  (SELECT st.thread_id, 1, true
   FROM input i JOIN content.subject_thread st ON st.route=i.route AND st.subject_id=i.subject_id
   WHERE st.thread_id >= i.after_id AND (st.thread_id,1) >= (i.after_id,i.after_kind)
   ORDER BY st.thread_id LIMIT (SELECT page_limit FROM input))
  UNION ALL
  (SELECT p.thread_id, 1, false
   FROM input i JOIN content.hosted_post_subject p ON p.route=i.route AND p.subject_id=i.subject_id
   WHERE p.thread_id >= i.after_id AND (p.thread_id,1) >= (i.after_id,i.after_kind)
   ORDER BY p.thread_id LIMIT (SELECT page_limit FROM input))
)
SELECT source_id, source_kind, bool_or(via_thread) IS TRUE AS via_thread
FROM sources GROUP BY source_id, source_kind
ORDER BY source_id, source_kind
LIMIT (SELECT page_limit FROM input);
