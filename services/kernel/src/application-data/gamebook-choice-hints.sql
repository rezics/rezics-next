-- Stop at the first active match per key. Byte offsets keep checks constant
-- time even at the end of a long path. A step beyond the cursor has no flag.
SELECT wanted.key
FROM unnest(:keys::text[]) AS wanted(key)
CROSS JOIN LATERAL (
  SELECT 1
  FROM application_data.record r
  WHERE route=:route AND account_id=:account_id AND app='gamebook' AND kind='page'
    AND application_data.gamebook_edition(record_id)=:edition::text
    AND application_data.gamebook_choices(account_id, record_id, value)
        @> ARRAY[:account_id::uuid::text || '/' || :edition::text || '/' || wanted.key]
    AND EXISTS (
      SELECT 1
      FROM jsonb_array_elements(value->'visits') WITH ORDINALITY AS v(item,n)
      WHERE substr(:active::text::bytea, split_part(record_id, '/', 3)::integer + v.n::integer - 1, 1)='1'::bytea
        AND (v.item->'selected') ? split_part(wanted.key, '/', -1)
        AND (wanted.key NOT LIKE 'picked:%' OR split_part(wanted.key, '/', 1)='picked:' || (v.item->>'chosenAt'))
    )
  LIMIT 1
) AS confirmed;
