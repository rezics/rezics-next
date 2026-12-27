-- A crash can commit the first native page before the scope stores its ID.
-- Seek every capture of the exact identity, including losing first-page races.
SELECT c.capture_id::text AS id,
       (SELECT h.hold_id::text FROM library.native_source_hold h
        WHERE h.route=c.route AND h.capture_id=c.capture_id ORDER BY h.hold_id LIMIT 1) AS first
FROM library.native_source_capture c
WHERE (c.route,c.collection_id,c.account_id,c.incarnation,c.generation,c.scope,
       c.owner_epoch,c.receiving_epoch,c.effect_key)=
      (:route::integer,:collection_id::uuid,:account_id::uuid,:incarnation::text,:generation::text::bigint,
       'curated',:epoch::integer,:epoch::integer::bigint,:effect_key::text)
ORDER BY c.collection_fence,c.account_fence,c.capture_id LIMIT 1;
