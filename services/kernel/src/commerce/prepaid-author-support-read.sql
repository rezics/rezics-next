SELECT term FROM commerce.prepaid_author_support
WHERE route = :route AND order_id = :order_id AND buyer_account_id = :buyer_account_id
  AND seller_account_id = :seller_account_id AND beneficiary_account_id = :beneficiary_account_id
  AND target_subject_id = :target_subject_id AND offer_id = :offer_id AND offer_revision = :offer_revision;
