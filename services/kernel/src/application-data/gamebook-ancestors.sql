-- Used only to switch to a previously abandoned branch. The edition bounds this read to 4096 pages.
SELECT split_part(record_id, '/', 3)::integer AS page_start,
       jsonb_path_query_array(value, '$.visits[*].parent') AS parents
FROM application_data.record
WHERE deletion_id IS NULL AND route=:route AND account_id=:account_id AND app='gamebook' AND kind='page'
  AND application_data.gamebook_edition(record_id)=:edition::text
  AND CASE WHEN app='gamebook' AND kind='page' THEN split_part(record_id, '/', 3)::integer END <= :target::integer
LIMIT 4096;
