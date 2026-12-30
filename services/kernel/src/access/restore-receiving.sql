SELECT access.auth_restore_receiving(
  :partition_no::integer, :generation::uuid, :access_incarnation::uuid,
  :database_identity::text, :owner_installation::text, :writer_fence::text
) AS installed;
