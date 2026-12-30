UPDATE library.erasure_job SET checkpoint=:checkpoint::jsonb,attempt=NULL,
  applicable=applicable OR :applicable::boolean, gap=:gap::nullable(text),
  due_at=clock_timestamp()+CASE WHEN :gap::nullable(text) IS NULL THEN interval '0' ELSE interval '5 seconds' END
WHERE route=:route::integer AND account_id=:account_id::uuid AND attempt=:attempt::uuid;
