SELECT copy_id AS id, account_id AS "accountId", subject_id AS "subjectId", kind, status,
       location, source, purchase,
       platform_id AS "platformId", external_item_id AS "externalItemId", platform_account AS "platformAccount",
       acquired_on::text AS "acquiredOn", disposed_on::text AS "disposedOn", note, revision,
       created_at::text AS "createdAt", updated_at::text AS "updatedAt", transaction_id AS "transactionId",
       library_profile_pin AS "libraryProfilePin", deletion_id AS "deletionId",
       deleted_at::text AS "deletedAt", restore_until::text AS "restoreUntil",
       coalesce(library.trash_deadline(route, account_id, 'library_copy', copy_id, deletion_id) <= :time::timestamptz, true) AS expired
FROM library.copy
WHERE route = :route::integer AND copy_id = :copy_id::uuid AND account_id = :account_id::uuid
FOR UPDATE;
