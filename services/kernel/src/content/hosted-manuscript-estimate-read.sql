-- Called only inside the closing public opening observation.
SELECT e.chapter_count::text AS chapter_count,
       CASE WHEN e.missing_character_count=0 THEN e.character_count::text END AS character_count,
       CASE WHEN e.missing_word_count=0 THEN e.word_count::text END AS word_count
FROM content.hosted_manuscript_estimate e
JOIN content.hosted_catalogue c USING (route,catalogue_id,publication_id)
WHERE e.route=:route::integer AND e.catalogue_id=:catalogue_id::uuid AND e.publication_id=:publication_id::uuid
  AND c.manuscript_id=c.catalogue_id AND c.thread_id IS NULL AND e.chapter_count>0
LIMIT 1;
