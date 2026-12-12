SELECT p.*, current_revision.author_id AS published_author
FROM atlas.publication p
LEFT JOIN atlas.revision current_revision
  ON (current_revision.route,current_revision.atlas_id,current_revision.revision)=(p.route,p.id,p.published)
WHERE p.route=$1 AND p.id=$2;
