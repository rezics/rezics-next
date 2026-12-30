SELECT w.item->>'title' AS title, w.item->>'notes' AS detail
FROM library.test_workspace_record w
WHERE w.owner_id=:owner::uuid AND w.entry_id=:id::uuid AND w.deletion_id=:deletion::uuid
  AND (w.owner_id=:actor::uuid OR EXISTS (
    SELECT 1 FROM access.organization_member m
    JOIN access.account a ON a.route=m.route AND a.account_id=m.organization_id
    WHERE m.route=:route::integer AND m.organization_id=w.owner_id AND m.member_account_id=:actor::uuid
      AND m.role='owner' AND m.valid @> clock_timestamp() AND a.state='active' AND NOT a.authn_fenced
  ))
LIMIT 1;
