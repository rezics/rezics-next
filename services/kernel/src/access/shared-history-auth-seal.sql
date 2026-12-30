INSERT INTO access.auth_receiving_closure (
  route, account_id, control_revision, version, at, native_obligation_id, closure_receipt_id,
  physical_closure, receiving_closure, continuation_id, source_receipt_id
)
VALUES (
  :route, :account_id::uuid, :control_revision::text::bigint, :version, :at::text::timestamptz,
  :native_obligation_id::text::bigint, :closure_receipt_id::uuid, :physical_closure, :receiving_closure,
  :continuation_id::uuid, :source_receipt_id::uuid
)
ON CONFLICT DO NOTHING;
