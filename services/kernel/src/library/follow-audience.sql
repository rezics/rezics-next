UPDATE library.follow SET audience = :audience
WHERE route = :route AND account_id = :account_id AND target_id = :target_id
  AND state = 'following' AND transaction_id = :transaction_id AND audience <> :audience
RETURNING true AS changed;
