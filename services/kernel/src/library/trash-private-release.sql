-- Transfer is complete only after the destination write and ticket consumption succeeded.
DELETE FROM library.private_withdrawal
WHERE route=:route::integer AND account_id=:account_id::uuid AND deletion_id=:deletion_id::uuid
RETURNING deletion_id;
