-- One exact selection per citation, checked under the viewer's current authority.
SELECT p.*, r.revision,r.author_id,s.revision IS NOT NULL AS released, current_revision.author_id AS published_author
FROM unnest($1::integer[], $2::uuid[], $3::integer[]) wanted(route,id,revision)
JOIN atlas.publication p USING (route,id)
JOIN atlas.revision r ON (r.route,r.atlas_id,r.revision)=(wanted.route,wanted.id,wanted.revision)
LEFT JOIN atlas.release s ON (s.route,s.atlas_id,s.revision)=(r.route,r.atlas_id,r.revision)
LEFT JOIN atlas.revision current_revision
  ON (current_revision.route,current_revision.atlas_id,current_revision.revision)=(p.route,p.id,p.published);
