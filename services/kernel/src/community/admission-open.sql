-- The locked Realm serializes review, issue, ban and publication. The predecessor
-- fence forbids a competing replacement even if an independent erasure removed it.
WITH prior AS MATERIALIZED (
  SELECT admission_id FROM community.realm_admission
  WHERE route = :route::integer AND realm_id = :realm_id::uuid AND account_id = :account_id::uuid
    AND admission_id = :previous::nullable(uuid)
  FOR UPDATE
), opened AS (
  INSERT INTO community.realm_admission AS a
    (route, realm_id, account_id, admission_id, admission_epoch, kind, state, message,
     created_at, expires_at, operation_id)
  SELECT :route::integer, :realm_id::uuid, :account_id::uuid, :id::uuid, :epoch::text::bigint,
          :kind::text, 'pending', :message::text, :at::timestamptz,
          :at::timestamptz + CASE WHEN :kind::text = 'invitation' THEN interval '168 hours' ELSE interval '720 hours' END,
          :operation_id::nullable(uuid)
  WHERE :previous::nullable(uuid) IS NULL OR EXISTS (SELECT 1 FROM prior)
  ON CONFLICT (route, realm_id, account_id) DO UPDATE
  SET admission_id = EXCLUDED.admission_id, admission_epoch = EXCLUDED.admission_epoch,
      kind = EXCLUDED.kind, state = 'pending', message = EXCLUDED.message, created_at = EXCLUDED.created_at,
      expires_at = EXCLUDED.expires_at, operation_id = EXCLUDED.operation_id, decided_at = NULL, published_at = NULL
  WHERE a.admission_id = :previous::nullable(uuid) AND a.created_at <= EXCLUDED.created_at
    AND (a.decided_at IS NULL OR a.decided_at <= EXCLUDED.created_at)
  RETURNING admission_id
)
SELECT admission_id FROM opened LIMIT 1;
