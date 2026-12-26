WITH candidates AS MATERIALIZED (
  SELECT split_part(record_id, '/', 3)::integer AS page_start, value
  FROM application_data.record
  WHERE route=:route AND account_id=:account_id AND app='gamebook' AND kind='page'
    AND starts_with(record_id, :edition::text || '/')
    AND jsonb_path_query_array(value, '$.visits[*].selected[*]') ?| :options::text[]
)
SELECT DISTINCT wanted.key
FROM candidates c
CROSS JOIN LATERAL jsonb_array_elements(c.value->'visits') WITH ORDINALITY AS v(item,n)
CROSS JOIN unnest(:keys::text[]) AS wanted(key)
WHERE substr(:active::text, c.page_start + v.n::integer - 1, 1) = '1'
  AND (v.item->'selected') ? right(wanted.key,39)
  AND (length(wanted.key)=39 OR wanted.key='picked:' || (v.item->>'chosenAt') || '/' || right(wanted.key,39));
