-- Use the same destructive-transaction check as the receipt delete trigger.
SELECT access.fence_release_ready(:route::integer,:account_id::uuid,:receipt_id::uuid) AS ready;
