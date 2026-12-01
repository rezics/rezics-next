DELETE FROM commerce.prepaid_author_support
WHERE route = :route AND buyer_account_id = :account_id AND order_id = ANY(:ids::uuid[])
RETURNING order_id AS id;
