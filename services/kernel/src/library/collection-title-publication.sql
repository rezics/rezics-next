-- One shared, immutable change domain. Never open a barrier for an empty directory.
SELECT EXISTS(SELECT 1 FROM library.collection_title_index) AS active,
       p.epoch::text, p.version::text, p.lineage, p.stamp::text,
       p.pending_subject::text AS subject, p.pending_stamp::text AS mark,
       p.resume_build::text AS resume, p.pending_through::text AS through
FROM (VALUES (:singleton::boolean)) q(singleton)
LEFT JOIN library.collection_title_publication p USING (singleton)
LIMIT 1;
