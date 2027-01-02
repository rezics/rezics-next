-- unbound: the validated page has at most 32 account keys in one explicit partition.
-- Public ID attribution carries no operator grant. Local positive authority
-- still requires the private Platform decision against the original issuer.
-- Removing an operator on an older, transferred owner must use the original
-- deletion instant for the native rating-counter relation.
WITH counter_time AS MATERIALIZED (
  SELECT set_config('rezics.operator_at', coalesce(:operator_at::nullable(text), ''), true)
)
INSERT INTO access.account AS a
    (route, account_id, kind, state, authn_fenced, minimum_authn_epoch,
     transaction_id, fence_receipt_id, handle, display_name, main_automated,
     main_source_position, main_source_slot, public_views)
SELECT i.route, i."accountId", i.kind, i.state, i.fenced, i."minimumAuthnEpoch",
       coalesce((i.erasure->>'transactionId')::uuid, i."transactionId"),
       (i.erasure->>'receiptId')::uuid,
       i.attribution->>'handle', i.attribution->>'displayName', coalesce((i.attribution->>'automated')::boolean, false),
       home.position + 1, i.slot,
       '{"posts":false,"reviews":false,"collections":false,"realms":false}'::jsonb
FROM jsonb_to_recordset(:records::jsonb) AS i(
  route integer, "accountId" uuid, kind text, state text, fenced boolean, "minimumAuthnEpoch" bigint,
  "transactionId" uuid, erasure jsonb, attribution jsonb, slot integer
)
JOIN core.partition home ON home.partition_no = :partition_no::integer AND home.write_state = 'active'
CROSS JOIN counter_time
WHERE (i.route >> 4) = home.partition_no
ORDER BY i.route, i."accountId"
ON CONFLICT (route, account_id) DO UPDATE
SET state = excluded.state, authn_fenced = excluded.authn_fenced,
    minimum_authn_epoch = excluded.minimum_authn_epoch, transaction_id = excluded.transaction_id,
    fence_receipt_id = excluded.fence_receipt_id, public_views = excluded.public_views,
    speakers_listed = false,
    handle = excluded.handle, display_name = excluded.display_name,
    main_automated = excluded.main_automated, main_source_position = excluded.main_source_position,
    main_source_slot = excluded.main_source_slot,
    avatar = CASE WHEN excluded.state <> 'deleted' THEN a.avatar END,
    avatar_url = CASE WHEN excluded.state <> 'deleted' THEN a.avatar_url END,
    biography = CASE WHEN excluded.state <> 'deleted' THEN a.biography END,
    links = CASE WHEN excluded.state <> 'deleted' THEN a.links ELSE '[]'::jsonb END,
    operator_account_id = CASE WHEN excluded.state <> 'deleted' THEN a.operator_account_id END,
    controller_id = CASE WHEN excluded.state <> 'deleted' THEN a.controller_id END,
    birth_date = CASE WHEN excluded.state <> 'deleted' THEN a.birth_date END,
    content_preferences = CASE WHEN excluded.state <> 'deleted' THEN a.content_preferences ELSE '{}'::jsonb END,
    suspension_reason = NULL, registration_id = NULL, registration_expires_at = NULL
WHERE a.kind = excluded.kind AND a.state <> 'deleted' AND excluded.minimum_authn_epoch >= a.minimum_authn_epoch;
