-- Presence only. A scoped suppression still needs its ordinary merged stream.
-- Each branch seeks at most one key per property and layer on the subject's partition.
SELECT wanted.property,
       EXISTS (
         SELECT FROM unnest(:contexts::uuid[]) AS layer(id)
         CROSS JOIN LATERAL (
           SELECT FROM semantic.inbound_link link
           WHERE link.route = :route::integer AND link.subject_id = :subject::uuid
             AND link.context_id = layer.id AND link.present
             AND link.property = wanted.property AND link.filter_value = '00000000-0000-0000-0000-000000000000'::uuid
           LIMIT 1
         ) hit
       ) AS inbound,
       EXISTS (
         SELECT FROM unnest(:contexts::uuid[]) AS layer(id)
         CROSS JOIN LATERAL (
           SELECT FROM semantic.outbound_link link
           WHERE link.route = :route::integer AND link.subject_id = :subject::uuid
             AND link.context_id = layer.id AND link.present AND link.relation
             AND link.property = wanted.property AND link.filter_value = '00000000-0000-0000-0000-000000000000'::uuid
           LIMIT 1
         ) hit
       ) AS outbound
FROM unnest(:properties::text[]) AS wanted(property);
