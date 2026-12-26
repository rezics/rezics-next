/* semantic.native-keyed:131:263:128 */
-- A privacy baseline belongs to the exact original enrollment. The owner
-- and privacy locks order it against a change after the initial read.
WITH owner AS MATERIALIZED (
  SELECT p.partition_no,p.epoch FROM core.partition p
  WHERE p.partition_no=:partition_no::integer AND p.write_state='active'
    AND p.epoch=:epoch::integer AND p.position=:command::text::bigint
  FOR SHARE
), head AS MATERIALIZED (
  SELECT h.partition_no,h.owner_epoch,h.position FROM owner p
  JOIN semantic.public_filter_privacy_head h ON h.partition_no=p.partition_no AND h.owner_epoch=p.epoch
  JOIN semantic.public_filter_home_enrollment e ON e.partition_no=p.partition_no AND e.bootstrap=:bootstrap::uuid
    AND e.complete AND e.owner_epoch=h.owner_epoch AND e.source_position=h.position AND e.receipt=:receipt::text
  WHERE NOT h.population_fenced AND h.position=:privacy::text::bigint
  FOR UPDATE OF h
), inserted AS (
  INSERT INTO semantic.public_filter_privacy_subject (partition_no,route,subject_id,owner_epoch,position)
  SELECT h.partition_no,b.route,b.id,h.owner_epoch,h.position
  FROM head h CROSS JOIN unnest(:routes::integer[],:ids::uuid[]) AS b(route,id)
  WHERE b.route/16=h.partition_no
  ORDER BY b.id LIMIT 128
  ON CONFLICT (partition_no,subject_id) DO NOTHING
  RETURNING subject_id
)
SELECT count(*)::integer AS inserted FROM inserted;
