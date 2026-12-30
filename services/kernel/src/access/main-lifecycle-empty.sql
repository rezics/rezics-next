-- unbound: one owner and its home, plus two indexed cross-home inventory probes.
-- The split command path requires an Access owner and holds its actor exclusion.
-- Check independent progress, application data and history keys as well: an
-- incomplete restore must not be mistaken for an unused identity.
SELECT NOT EXISTS (
         SELECT FROM access.account WHERE route = :route::integer AND account_id = :account_id::uuid
       ) AND NOT EXISTS (
         SELECT FROM access.erasure WHERE route = :route AND account_id = :account_id
       ) AND NOT EXISTS (
         SELECT FROM access.lifecycle_fence_receipt WHERE route = :route AND account_id = :account_id
       ) AND NOT EXISTS (
         SELECT FROM access.account_preferences WHERE route = :route AND account_id = :account_id
       ) AND NOT EXISTS (
         SELECT FROM access.rating_counter_controller WHERE route = :route AND account_id = :account_id
       ) AND NOT EXISTS (
         SELECT FROM access.live_copy_inventory WHERE account_id = :account_id
       ) AND NOT EXISTS (
         SELECT FROM access.live_copy_business_inventory WHERE account_id = :account_id
       ) AND NOT EXISTS (
         SELECT FROM application_data.namespace WHERE route = :route AND account_id = :account_id
       ) AND NOT EXISTS (
         SELECT FROM library.follow_count_owner WHERE route = :route AND account_id = :account_id
       ) AND NOT EXISTS (
         SELECT FROM library.hosted_reading_fence WHERE route = :route AND account_id = :account_id
       ) AND NOT EXISTS (
         SELECT FROM library.hosted_reading WHERE route = :route AND account_id = :account_id
       ) AND NOT EXISTS (
         SELECT FROM library.progress_session WHERE route = :route AND account_id = :account_id
       ) AND NOT EXISTS (
         SELECT FROM library.progress_head WHERE route = :route AND account_id = :account_id
       ) AND NOT EXISTS (
         SELECT FROM library.progress_discovery_generation WHERE route = :route AND account_id = :account_id
       ) AND NOT EXISTS (
         SELECT FROM core.receipt
         WHERE partition_no = :route / 16 AND principal_kind = 'account' AND principal_id = :account_id
       ) AND NOT EXISTS (
         SELECT FROM core.history_locator
         WHERE partition_no = :route / 16 AND account_route = :route AND account_id = :account_id
       ) AND NOT EXISTS (
         SELECT FROM core.history_progress WHERE account_route = :route AND account_id = :account_id
       ) AS unused;
