-- Repair oldest first. The exact stamp guards acknowledgement against a
-- newer change arriving while the external projector owns no transaction.
SELECT subject::text, terminal::text, dirty::text AS mark
FROM library.collection_title_interest i
WHERE build=:build::uuid AND dirty IS NOT NULL
ORDER BY i.dirty,i.subject LIMIT 100;
