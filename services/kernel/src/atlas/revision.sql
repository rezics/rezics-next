SELECT r.revision,r.title,r.description,r.subject_ids,r.definition,r.author_id,
       s.revision IS NOT NULL AS released
FROM atlas.revision r
LEFT JOIN atlas.release s USING (route,atlas_id,revision)
WHERE r.route=$1 AND r.atlas_id=$2 AND r.revision=$3
  AND ($4::boolean OR s.revision IS NOT NULL);
