SELECT requested.vertex::text AS vertex, coalesce(v.revision, 0)::text AS revision
FROM unnest(:vertices::uuid[]) AS requested(vertex)
LEFT JOIN semantic.follows_vertex v ON v.vertex = requested.vertex;
