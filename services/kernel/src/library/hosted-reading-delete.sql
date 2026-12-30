WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route,
         :account_id::uuid AS account_id,
         :subject_id::uuid AS subject_id,
         :expected_revision::bigint AS expected_revision
), removed AS (
DELETE FROM library.hosted_reading AS stored
USING input
WHERE stored.route = input.route
  AND stored.account_id = input.account_id
  AND stored.subject_id = input.subject_id
  AND stored.revision = input.expected_revision
RETURNING stored.*
), retained AS (
  INSERT INTO library.private_withdrawal(route, account_id, deletion_id, payload)
  SELECT route, account_id, core.register_trash(route, account_id, 'library_hosted_reading', subject_id::text,
         NULL, :at::timestamptz, NULL), to_jsonb(removed) || jsonb_build_object('target_sha256', encode(target_sha256, 'hex'), 'revision', revision::text, 'activity_sequence', activity_sequence::text)
  FROM removed
  RETURNING deletion_id
)
SELECT subject_id FROM removed WHERE EXISTS (SELECT 1 FROM retained);
