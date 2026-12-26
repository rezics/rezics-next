WITH removed AS (
  DELETE FROM application_data.record
  WHERE route=:route AND account_id=:account_id AND app='gamebook'
    AND kind IN ('head','page') AND application_data.gamebook_edition(record_id)=:edition::text
  RETURNING bytes
)
UPDATE application_data.namespace
SET generation=generation+1, change_no=change_no+1,
  record_count=record_count-(SELECT count(*)::integer FROM removed),
  used_bytes=used_bytes-(SELECT coalesce(sum(bytes),0)::integer FROM removed)
WHERE route=:route AND account_id=:account_id AND app='gamebook';
