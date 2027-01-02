-- One immutable command coordinate. Only the guarded retirement of the original
-- operator root can mark its delivery consumed.
SELECT continuation_id FROM access.governance_delivery
WHERE route=:route::integer AND transaction_id=:transaction_id::uuid AND consumed
LIMIT 1 FOR SHARE;
