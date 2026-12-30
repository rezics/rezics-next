SELECT category,operation,sum(requests)::text AS requests,sum(bytes)::text AS bytes
FROM content.file_traffic WHERE day=:day::text::date GROUP BY category,operation ORDER BY category,operation;
