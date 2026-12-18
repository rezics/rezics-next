-- A fork remains a complete independent draft. Publish its citation only while the same source can be opened.
SELECT t.route,t.id,t.realm_id,t.owner_id,t.visibility,t.retired,t.published,r.kind,r.revision
FROM unnest(:routes::integer[], :ids::uuid[], :revisions::integer[]) wanted(route,id,revision)
JOIN templates.creation_template t USING (route,id)
JOIN templates.creation_template_revision r ON
  (r.route,r.template_id,r.revision)=(wanted.route,wanted.id,wanted.revision)
WHERE r.format_version=1;
