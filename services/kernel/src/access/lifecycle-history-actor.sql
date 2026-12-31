-- The ballot relay reads original log slots directly. Its checkpoint is
-- independent of the voter eligibility effect, even on a home with no votes.
-- Platform shares this statement but has no Rating or Account agent tables.
SELECT o.position::text AS position
FROM core.outbox o
JOIN core.partition p ON p.partition_no=o.partition_no AND p.write_state='active'
  AND p.moved_to IS NULL AND p.epoch>=o.epoch AND p.position>=o.position
WHERE o.partition_no=:partition_no::integer AND o.position=:position::bigint
  AND o.event_seq=:event_seq::integer AND o.type=:event_type::text
  AND (
    (to_regclass('platform_control.installation') IS NOT NULL
      AND to_regclass('rating.classification_ballot_actor') IS NULL)
    OR (
      to_regclass('platform_control.installation') IS NULL
      AND to_regclass('rating.classification_ballot_actor') IS NOT NULL
      AND EXISTS (
        SELECT FROM core.consumer_checkpoint b
        WHERE b.partition_no=o.partition_no AND b.consumer='rating_classification_ballot'
          AND b.position>=o.position AND b.epoch BETWEEN o.epoch AND p.epoch
        FOR SHARE OF b
      )
      AND NOT EXISTS (
        SELECT FROM (VALUES ('rating_voter_eligibility'),('account_agent')) AS required(consumer)
        WHERE NOT EXISTS (
          SELECT FROM core.history_event_consumer c
          WHERE (c.partition_no,c.position,c.event_seq,c.consumer)=(o.partition_no,o.position,o.event_seq,required.consumer)
            AND c.workflow_id=concat('fx:',o.epoch,':',o.partition_no,':',o.position,':',o.event_seq,':',c.consumer)
            AND c.state='completed' AND c.coordinate_only
          FOR SHARE OF c
        )
      )
    )
  )
LIMIT 1 FOR SHARE OF p,o;
