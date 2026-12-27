-- Lock the same active owner cut before correcting the derived counter.
WITH owner AS MATERIALIZED (
  SELECT partition_no FROM core.partition
  WHERE partition_no=:partition_no::integer AND write_state='active'
    AND epoch=:epoch::integer AND position=:position::text::bigint
  FOR SHARE
)
UPDATE semantic.partition_subjects s SET visible=:visible::text::bigint
FROM owner
WHERE s.partition_no=owner.partition_no AND s.canonical_count=:inventory::text::bigint
  AND s.visible=:recorded::text::bigint AND s.erased_visible=:withheld::text::bigint;
