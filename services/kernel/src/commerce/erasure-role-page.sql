-- One active home or a fixed prefix of co-located homes. The history seal
-- guards insertions of Commerce roles and survives the discovery transaction.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :account_id::uuid AS account_id,
         :first::integer AS lo, :end_partition::integer AS hi
)
SELECT
  (SELECT r.partition_no FROM commerce.erasure_role r
   WHERE r.account_id = i.account_id AND r.source = 'prepaid_author_support'
     AND r.partition_no >= i.lo AND r.partition_no < i.hi
   ORDER BY r.partition_no, r.locator LIMIT 1) AS "privateHome",
  EXISTS (SELECT FROM commerce.erasure_role r
    WHERE r.account_id = i.account_id AND r.source <> 'prepaid_author_support'
      AND r.partition_no >= i.lo AND r.partition_no < i.hi) AS restricted,
  EXISTS (SELECT FROM access.live_copy_business_inventory b
    WHERE b.account_id = i.account_id AND b.route >= i.lo * 16 AND b.route < i.hi * 16)
  OR EXISTS (SELECT FROM access.live_copy_inventory l
    WHERE l.account_id = i.account_id AND l.route >= i.lo * 16 AND l.route < i.hi * 16) AS "liveCopies"
FROM input i, core.history_family_domain d
WHERE d.singleton AND d.generation = :generation::text::bigint
  AND i.hi - i.lo BETWEEN 1 AND 16
  AND (i.hi = i.lo + 1 OR EXISTS (SELECT FROM core.partition_coverage WHERE singleton AND ready FOR SHARE))
  AND NOT EXISTS (
    SELECT FROM generate_series(i.lo, i.hi - 1) AS home
    WHERE (
      SELECT true FROM core.history_seal s JOIN core.partition p USING (partition_no)
      WHERE s.partition_no = home AND s.account_route = i.route AND s.account_id = i.account_id
        AND s.barrier_id = i.account_id AND s.phase IN ('sealed','complete')
        AND p.write_state = 'active' AND p.moved_to IS NULL
      LIMIT 1
    ) IS NOT TRUE
  )
LIMIT 1 FOR SHARE OF d;
