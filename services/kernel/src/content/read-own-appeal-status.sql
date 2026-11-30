SELECT appeal.appeal_id, appeal.decision_id, appeal.outcome
FROM content.moderation_appeal AS appeal
WHERE appeal.route = :route::integer
  AND appeal.appeal_id = :appeal_id::uuid
  AND appeal.appellant_account_id = :appellant_id::uuid;
