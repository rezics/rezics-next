SELECT EXISTS (
  SELECT 1 FROM commerce.buyer_payment_profile
  WHERE route = :route AND buyer_account_id = :account_id
) AS "hasProfile";
