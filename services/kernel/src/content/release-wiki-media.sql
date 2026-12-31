-- Release lost uses before charging additions, even for a full holder.
-- If an old cover survives in the gallery it must vacate the cover limit
-- before the replacement enters it, independent of UPDATE row order.
UPDATE content.media
SET wiki_active=(media_id=ANY(:retained::uuid[])),
    wiki_purpose=CASE WHEN media_id=ANY(:retained) THEN 'screenshot' ELSE wiki_purpose END
WHERE route=:route::integer AND container_id=:subject_id::uuid AND wiki_active
  AND (NOT (media_id=ANY(:retained)) OR (wiki_purpose='cover' AND NOT (media_id=ANY(:covers::uuid[]))));
