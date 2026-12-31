-- Preserve the exact slot and retry without persisting errors or a payload.
UPDATE library.native_projection_lane SET attempt=NULL,
  due_at=clock_timestamp()+CASE WHEN :stopping::boolean THEN interval '0'
    ELSE power(2,least(failures,9))*interval '1 second' END,
  failures=CASE WHEN :stopping::boolean THEN failures ELSE least(failures+1,10) END
WHERE partition_no=:partition_no::integer AND consumer=:consumer::text AND attempt=:attempt::uuid;
