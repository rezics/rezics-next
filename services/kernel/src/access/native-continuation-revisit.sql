-- A child can commit behind a retained raw cursor while a reader is finishing.
-- Revisit only this partition, after locking the progress and blocked page.
UPDATE access.erasure_progress
SET partition_no=:partition_no::integer,cursor=NULL,result=NULL,state='discovering'
WHERE route=:route::integer AND account_id=:account_id::uuid AND store='erasure_continuation_role'
  AND role='account_id' AND last_page=:page::integer AND result IS NOT NULL
RETURNING last_page;
