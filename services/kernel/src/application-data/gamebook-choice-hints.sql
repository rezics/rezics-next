-- Search all requested keys together. A missing key must not cause another
-- pass through a long route. The index includes the reader and edition.
WITH candidates AS MATERIALIZED (
  SELECT record_id, value
  FROM application_data.record
  WHERE deletion_id IS NULL AND route=:route AND account_id=:account_id AND app='gamebook' AND kind='page'
    AND application_data.gamebook_choices(account_id, record_id, value) && ARRAY(
      SELECT :account_id::uuid::text || '/' || :edition::text || '/' || wanted.key
      FROM unnest(:keys::text[]) AS wanted(key)
    )
)
-- A hit can be on an abandoned path within the same page. Test both the
-- ancestry flag at this byte offset and the placement on this exact visit.
SELECT DISTINCT hint.key
FROM candidates
CROSS JOIN LATERAL jsonb_array_elements(value->'visits') WITH ORDINALITY AS v(item,n)
CROSS JOIN LATERAL jsonb_array_elements_text(v.item->'selected') AS answer(option_id)
CROSS JOIN LATERAL (VALUES (option_id), ('picked:' || (v.item->>'chosenAt') || '/' || option_id)) AS hint(key)
WHERE application_data.gamebook_edition(record_id)=:edition::text
  AND substr(:active::text::bytea, split_part(record_id, '/', 3)::integer + v.n::integer - 1, 1)='1'::bytea
  AND hint.key = ANY(:keys::text[]);
