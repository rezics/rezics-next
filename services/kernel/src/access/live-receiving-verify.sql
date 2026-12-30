SELECT CASE
  WHEN current_user <> session_user OR pg_catalog.pg_is_in_recovery() THEN false
  WHEN access.auth_restore_incarnation() IS DISTINCT FROM :incarnation::uuid THEN false
  ELSE pg_catalog.current_database()::text = :database_name::text
    AND (pg_catalog.pg_control_system()).system_identifier::text = :system_identifier::text
    AND (pg_catalog.pg_control_checkpoint()).timeline_id = :timeline::integer
END AS verified;
