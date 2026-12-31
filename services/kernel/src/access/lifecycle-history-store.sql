SELECT to_regclass('platform_control.installation') IS NOT NULL AS platform,
       to_regclass('search.discovery_generation') IS NOT NULL AS search;
