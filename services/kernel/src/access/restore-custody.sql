SELECT access.auth_restore_custody(
  :route::integer, :account_id::uuid, :version::integer, :at::text::timestamptz,
  :binding::jsonb, :access_incarnation::uuid, :physical_closure::text, :receiving_closure::text
) AS installed;
