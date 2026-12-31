-- Transfer only the exact locally committed wake inside the effects transaction.
-- A late replay of a transferred receipt cannot restart a completed directory walk.
WITH original AS MATERIALIZED (
  SELECT o.partition_no, o.position, c.state
  FROM core.outbox o JOIN core.history_event_consumer c USING (partition_no, position, event_seq)
  WHERE o.partition_no = :partition::integer AND o.position = :position::text::bigint
    AND o.id = :event::uuid AND o.epoch = :owner_epoch::integer
    AND o.type = :type::text AND o.payload_state = 'present' AND o.data = :data::jsonb
    AND c.consumer = :consumer::text AND (:identity_epoch::text::bigint > 0 OR o.subject = :source::uuid::text)
  LIMIT 1
), admitted AS (
  -- Other participants wake the same coordinator. Only the job home can
  -- publish the mapping and always emits its own event in that commit.
  INSERT INTO commerce.subject_offer_work AS work(partition_no, source_id, identity_epoch, wake_position)
  SELECT partition_no, :source::uuid, :identity_epoch::text::bigint, position
  FROM original WHERE state = 'open' AND partition_no = :home::integer
  ON CONFLICT (partition_no, source_id, identity_epoch) DO UPDATE
  SET wake_position = EXCLUDED.wake_position, wait_step = 0,
      next_run = CASE WHEN work.lease IS NULL THEN LEAST(work.next_run, statement_timestamp()) ELSE work.next_run END
  WHERE EXCLUDED.wake_position > work.wake_position
)
SELECT true AS valid FROM original LIMIT 1;
