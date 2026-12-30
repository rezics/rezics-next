WITH advanced AS (
  UPDATE application_data.namespace
  SET change_no=change_no+1, record_count=:record_count, used_bytes=:used_bytes
  WHERE route=:route AND account_id=:account_id AND app=:app
  RETURNING route, account_id, app, change_no
)
INSERT INTO application_data.record (route, account_id, app, kind, record_id, revision, value, bytes, change_no, tombstone_id)
SELECT route, account_id, app, :kind::text, :id::text, :revision::integer, :value::nullable(text)::jsonb, :bytes::integer, change_no, :episode::nullable(uuid)
FROM advanced
ON CONFLICT (route, account_id, app, kind, record_id) WHERE deletion_id IS NULL DO UPDATE
SET revision=EXCLUDED.revision, value=EXCLUDED.value, bytes=EXCLUDED.bytes, change_no=EXCLUDED.change_no,
    tombstone_id=EXCLUDED.tombstone_id;
