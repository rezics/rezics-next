-- Parsed MAL, Bangumi and VNDB rows have immediate parent FKs. AniList headers
-- and rows share a single account prefix. Expiry and soft deletion do not count.
SELECT true AS released
FROM access.erasure e
JOIN access.account a USING(route,account_id)
JOIN library.shelf_maintenance s USING(route,account_id)
WHERE e.route=:route::integer AND e.account_id=:account_id::uuid
  AND a.state='deleted' AND a.authn_fenced AND s.mode IN ('purging','purged')
  AND NOT EXISTS (SELECT FROM library.list_import_anilist x WHERE x.route=e.route AND x.account_id=e.account_id)
  AND NOT EXISTS (SELECT FROM library.list_import_mal x WHERE x.route=e.route AND x.account_id=e.account_id)
  AND NOT EXISTS (SELECT FROM library.bangumi_upload x WHERE x.route=e.route AND x.account_id=e.account_id)
  AND NOT EXISTS (SELECT FROM library.vndb_import x WHERE x.route=e.route AND x.account_id=e.account_id)
LIMIT 1 FOR SHARE OF e,a,s;
