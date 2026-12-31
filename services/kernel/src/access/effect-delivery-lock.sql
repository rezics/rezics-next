SELECT partition_no
FROM access.effect_delivery_home
WHERE consumer=:consumer::text AND partition_no=:partition_no::integer AND lease=:lease::uuid
LIMIT 1 FOR UPDATE;
