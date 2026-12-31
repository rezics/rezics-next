-- unbound: take at most one of eight indexed scheduling keys before the independent home command.
WITH due AS MATERIALIZED (
  SELECT job_id,locator,next_attempt FROM core.local_history_work
  WHERE receiver=:receiver::text AND next_attempt<=now()
  ORDER BY next_attempt,job_id,locator LIMIT 8
), picked AS MATERIALIZED (
  SELECT w.job_id,w.locator,
    CASE WHEN w.receiver='account-copy' THEN get_byte(w.locator,2)*256+get_byte(w.locator,3)
         ELSE j.partition_no END AS partition_no FROM due d
  JOIN core.local_history_work w USING(job_id,locator)
  JOIN core.preference_history_job j USING(job_id)
  WHERE w.receiver=:receiver::text AND w.next_attempt=d.next_attempt
  ORDER BY d.next_attempt,d.job_id,d.locator LIMIT 1 FOR UPDATE OF w,j SKIP LOCKED
), claimed AS (
  UPDATE core.local_history_work w SET next_attempt=now()+interval '10 seconds'
  FROM picked p WHERE w.job_id=p.job_id AND w.locator=p.locator
  RETURNING w.job_id,w.locator,w.selected_original_id,w.partition_epoch,w.next_attempt::text AS ticket,p.partition_no
), changed_home AS (
  UPDATE core.preference_history_job j SET phase='scan',scan_partition=0,verify_partition=0,
    scan_type=NULL,scan_locator=NULL,gap=NULL,next_run=now()
  FROM claimed c JOIN core.partition p USING(partition_no)
  WHERE j.job_id=c.job_id AND j.phase='pending' AND p.write_state='active' AND p.epoch<>c.partition_epoch
)
SELECT job_id,partition_no,locator,selected_original_id,partition_epoch,ticket,
       :receiver::text='account-copy' AND EXISTS (
         SELECT FROM core.agent_identity_history_copy c WHERE c.partition_no=w.partition_no
           AND c.artifact_type=CASE WHEN octet_length(w.locator)=14 THEN 'outbox-event/v1' ELSE 'command-receipt/v1' END
           AND c.locator=w.locator
       ) AS identity_copy
FROM claimed w LIMIT 1;
