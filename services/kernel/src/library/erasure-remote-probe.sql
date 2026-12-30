-- Read only under the complete local placement fence. Every copied role has an account-leading seek.
WITH input AS NOT MATERIALIZED (
  SELECT :account_id::uuid AS id, :route::integer AS route
)
SELECT role.store FROM input
CROSS JOIN LATERAL (VALUES
  ('bulk_effect', EXISTS (SELECT FROM library.bulk_effect WHERE account_id=input.id)),
  ('bulk_operator', EXISTS (SELECT FROM library.bulk_operation WHERE initiator->'originalAccount'->>'operatorAccountId'=input.id::text)),
  ('bulk_principal', EXISTS (SELECT FROM library.bulk_operation WHERE split_part(initiator->'actor'->>'requestedBy',':',4)=input.id::text)),
  ('publication_operator', EXISTS (SELECT FROM library.collection_publication_operation WHERE record->'originalAccount'->>'operatorAccountId'=input.id::text)),
  ('publication_principal', EXISTS (SELECT FROM library.collection_publication_operation WHERE split_part(record->'actor'->>'requestedBy',':',4)=input.id::text)),
  ('type_preparation_principal', EXISTS (SELECT FROM library.type_preparation_header WHERE split_part(principal_namespace->'basis'->>'requestedBy',':',4)=input.id::text)),
  ('identity_handoff', EXISTS (SELECT FROM library.identity_epoch_participant_handoff WHERE owner_id=input.id)),
  ('identity_follow_recipient', EXISTS (SELECT FROM library.identity_epoch_foreign_follow_recipient WHERE account_id=input.id)),
  ('identity_follow_ack', EXISTS (SELECT FROM library.identity_epoch_foreign_follow_new_ack WHERE account_id=input.id)),
  ('follow_count_pair', EXISTS (SELECT FROM library.follow_count_pair WHERE account_id=input.id)),
  ('follow_count_support', EXISTS (SELECT FROM library.follow_count_support WHERE account_id=input.id)),
  ('passage_import_source', EXISTS (SELECT FROM library.passage_notebook_import WHERE source_account_id=input.id)),
  ('workspace_action', EXISTS (SELECT FROM library.test_workspace_action WHERE owner_id=input.id)
    OR EXISTS (SELECT FROM library.test_workspace_action WHERE actor_id=input.id)),
  ('workspace_issued', EXISTS (SELECT FROM library.test_workspace_issued WHERE owner_id=input.id)),
  ('workspace_chunk', EXISTS (SELECT FROM library.test_workspace_chunk WHERE owner_id=input.id)),
  ('workspace_curator', EXISTS (SELECT FROM library.test_workspace_curator WHERE owner_id=input.id)
    OR EXISTS (SELECT FROM library.test_workspace_curator WHERE member_id=input.id)),
  ('workspace_record', EXISTS (SELECT FROM library.test_workspace_record WHERE owner_id=input.id)
    OR EXISTS (SELECT FROM library.test_workspace_record WHERE created_by=input.id)),
  ('workspace_seat', EXISTS (SELECT FROM library.test_workspace_seat WHERE owner_id=input.id)
    OR EXISTS (SELECT FROM library.test_workspace_seat WHERE member_id=input.id)),
  ('shelf_maintenance', EXISTS (SELECT FROM library.shelf_maintenance WHERE route=input.route AND account_id=input.id
    AND mode IN ('open','rebuilding')))
) AS role(store,found) WHERE role.found;
