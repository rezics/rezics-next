SELECT target_id AS id, target_type AS "targetType", target_account_kind AS "accountKind", updated_at AS "savedAt", audience, transaction_id AS "transactionId"
FROM library.follow
WHERE route = :route AND account_id = :account_id AND state = 'following';
