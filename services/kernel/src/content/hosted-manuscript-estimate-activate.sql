-- The sealed generation and the entire authority pass have already been checked.
-- Consume private state exactly once, including any unsupported partial prefix.
WITH candidate AS (
  DELETE FROM content.hosted_manuscript_candidate
  WHERE route=:route::integer AND catalogue_id=:catalogue_id::uuid AND generation_id=:generation_id::uuid
  RETURNING *
), complete AS (
  SELECT * FROM candidate
  WHERE generation_sequence=:generation_sequence::text::bigint AND canonical_uses=:chapter_count::text::bigint
), cleared AS (
  DELETE FROM content.hosted_manuscript_estimate
  WHERE route=:route AND catalogue_id=:catalogue_id AND NOT EXISTS (SELECT FROM complete)
)
INSERT INTO content.hosted_manuscript_estimate
  (route,catalogue_id,selection_id,publication_id,chapter_count,character_count,word_count,missing_character_count,missing_word_count)
SELECT route,catalogue_id,generation_id,:publication_id::uuid,
       chapter_count,character_count,word_count,missing_character_count,missing_word_count
FROM complete
ON CONFLICT (route,catalogue_id) DO UPDATE SET
  selection_id=excluded.selection_id,publication_id=excluded.publication_id,
  chapter_count=excluded.chapter_count,character_count=excluded.character_count,word_count=excluded.word_count,
  missing_character_count=excluded.missing_character_count,missing_word_count=excluded.missing_word_count;
