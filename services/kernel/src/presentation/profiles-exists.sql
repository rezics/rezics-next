SELECT 1 AS present
FROM presentation.profile
WHERE route = :route::integer AND digest = :digest::text;
