-- Exact native keys only. Draft titles, private metadata and document bodies never leave Templates.
SELECT t.route, t.id::text AS id, t.owner_id::text AS "ownerId", r.revision, r.title, r.description,
       r.kind AS "templateKind", r.language, r.tags
FROM unnest(:routes::integer[], :ids::uuid[]) wanted(route, id)
JOIN templates.creation_template t ON (t.route,t.id) = (wanted.route,wanted.id)
JOIN templates.creation_template_revision r ON (r.route,r.template_id,r.revision) = (t.route,t.id,t.published)
WHERE t.visibility = 'public' AND t.realm_id IS NULL AND t.published IS NOT NULL AND NOT t.retired AND r.format_version = 1;
