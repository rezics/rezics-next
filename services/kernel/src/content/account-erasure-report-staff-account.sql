-- Serialize a copied reviewer or assignment with the authoritative deletion.
SELECT a.state='deleted' AS deleted
FROM access.account a
WHERE a.route=:route::integer AND a.account_id=:account_id::uuid
LIMIT 1 FOR SHARE;
