UPDATE library.copy
SET status = :status, location = :location::nullable(text), source = :source::nullable(text),
    purchase = :purchase::nullable(text),
    platform_id = :platform_id::nullable(uuid), external_item_id = :external_item_id::nullable(text),
    platform_account = :platform_account::nullable(text),
    acquired_on = :acquired_on::nullable(date), disposed_on = :disposed_on::nullable(date),
    note = :note::nullable(text), revision = revision + 1, updated_at = :time, transaction_id = :transaction_id,
    status_profile_pin = COALESCE(:library_profile_pin::nullable(jsonb), status_profile_pin),
    media_condition = :media_condition::nullable(jsonb),
    packaging_condition = :packaging_condition::nullable(jsonb)
WHERE deletion_id IS NULL AND route = :route AND copy_id = :copy_id AND revision = :revision
RETURNING route, copy_id AS id, account_id AS "accountId", subject_id AS "subjectId", kind, status, location, source, purchase,
          platform_id AS "platformId", external_item_id AS "externalItemId", platform_account AS "platformAccount",
          acquired_on::text AS "acquiredOn", disposed_on::text AS "disposedOn", note, revision,
          created_at::text AS "createdAt", updated_at::text AS "updatedAt", transaction_id AS "transactionId",
          media_condition AS "mediaCondition", packaging_condition AS "packagingCondition";
