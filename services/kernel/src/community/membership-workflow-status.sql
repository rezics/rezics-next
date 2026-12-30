SELECT status, name FROM dbos.workflow_status WHERE workflow_uuid = :id::text;
