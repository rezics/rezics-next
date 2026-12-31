-- An outbox address is not a receipt. Check the original transaction and
-- exactly one consecutive slot. The watch binds the physical source key to
-- History's immutable proof of the whole receiving scope, including effects.
WITH input AS (
  SELECT :partition_no::integer AS partition_no, :account_route::integer AS account_route,
         :account_id::uuid AS account_id, :barrier_version::integer AS version,
         :barrier_at::text AS at
), held AS MATERIALIZED (
  SELECT c.partition_no,c.account_id,c.role,c.transaction_id,c.outbox_position,c.next_event,c.event_count,
         i.account_route,i.version,i.at,h.epoch
  FROM input i JOIN semantic.erasure_shared_custody c USING(partition_no,account_id)
  JOIN core.partition h ON h.partition_no=c.partition_no AND h.write_state='active'
  JOIN semantic.erasure_home m ON (m.partition_no,m.account_id)=(c.partition_no,c.account_id)
    AND m.state='complete' AND m.at=i.at::timestamptz
  JOIN semantic.erasure_source_seal s ON (s.partition_no,s.account_id)=(c.partition_no,c.account_id)
    AND s.version=i.version AND s.at=i.at::timestamptz
  WHERE c.state='pending'
  ORDER BY c.role,c.transaction_id,c.outbox_position LIMIT 1 FOR UPDATE OF c FOR SHARE OF m,s,h
), slot AS MATERIALIZED (
  SELECT h.*,o.epoch AS original_epoch,o.type,o.event_count AS total,o.payload_state,o.xmin AS event_xid,
         o.type='com.rezics.semantic.erasure.checkpoint.v1' AND o.event_count=1 AND o.event_seq=0
            AND o.history_roles=0 AND o.subject IS NULL AND o.data='{}'::jsonb AS technical,
         o.type='com.rezics.semantic.identity-epoch.progress.v1' AND o.event_count=1 AND o.event_seq=0
            AND o.history_roles=0 AND o.subject IS NULL AND o.data->>'generation' ~ '^[1-9][0-9]*$'
            AND o.data=jsonb_build_object('partition',h.partition_no,'generation',o.data->>'generation') AS mapping
  FROM held h JOIN core.outbox o
    ON (o.partition_no,o.position,o.event_seq)=(h.partition_no,h.outbox_position,h.next_event)
  WHERE o.event_count BETWEEN 1 AND 1000 AND (h.event_count IS NULL OR h.event_count=o.event_count)
  FOR SHARE OF o
), receipts AS MATERIALIZED (
  SELECT r.partition_no,r.transaction_id,r.epoch,r.position,r.command_kind,r.payload_state,
         jsonb_build_array(r.principal_kind,r.principal_id,r.command_kind,r.idempotency_key) AS source_key
  FROM held h JOIN core.receipt r ON (r.partition_no,r.transaction_id)=(h.partition_no,h.transaction_id)
  LIMIT 2 FOR SHARE OF r
), origin AS MATERIALIZED (
  SELECT s.*, EXISTS (
    SELECT FROM semantic.erasure_source_commit n
    WHERE (n.partition_no,n.transaction_id,n.epoch,n.position) =
          (s.partition_no,s.transaction_id,s.original_epoch,s.outbox_position) AND n.agent_event
  ) AS agent, EXISTS (
    SELECT FROM semantic.erasure_source_commit n
    JOIN editorial.write_basis b USING(partition_no,transaction_id,epoch,position)
    JOIN semantic.erasure_copy_role r USING(partition_no,transaction_id)
    WHERE (n.partition_no,n.transaction_id,n.epoch,n.position) =
          (s.partition_no,s.transaction_id,s.original_epoch,s.outbox_position)
      AND b.principal_kind='account' AND b.principal_id='00000000-0000-8000-8000-000000000001'
      AND b.client_id IN ('internal-semantic-links','internal-semantic-context-directory','internal-semantic-provider-review')
      AND (r.account_id,r.role)=(s.account_id,s.role)
  ) OR EXISTS (
    -- A real mapping effect can install a link or invalidate a page. Its
    -- event still needs the ordinary History role and consumer proofs.
    SELECT FROM semantic.identity_epoch_native_commit n
    JOIN semantic.identity_epoch_mapping_effect e USING(partition_no,transaction_id)
    JOIN semantic.erasure_source_role r USING(partition_no,transaction_id)
    WHERE (n.partition_no,n.transaction_id,n.epoch,n.position)=
          (s.partition_no,s.transaction_id,s.original_epoch,s.outbox_position)
      AND n.epoch=s.epoch AND n.purpose='mapping' AND n.xmin=e.xmin AND r.xmin=n.xmin
      AND (r.account_id,r.role)=(s.account_id,s.role)
      AND s.type IN ('com.rezics.semantic.links.keys-changed.v1',
                     'com.rezics.semantic.subject_page.dependencies_changed.v1',
                     'com.rezics.semantic.subject_page.repair_requested.v1')
      AND NOT EXISTS(SELECT FROM editorial.write_basis b
                     WHERE (b.partition_no,b.transaction_id)=(n.partition_no,n.transaction_id))
    FOR SHARE OF n,e,r
  ) AS receiver, EXISTS (
    -- A technical identity wake is receipt-free. Its own immutable native
    -- commit and role must be the writer of this exact slot. A different
    -- epoch, unconsumed locator or additional sibling cannot use this path.
    SELECT FROM semantic.identity_epoch_native_commit n
    JOIN semantic.erasure_source_role r USING(partition_no,transaction_id)
    JOIN core.consumer_checkpoint relay ON relay.partition_no=n.partition_no
      AND relay.consumer='effects' AND relay.epoch=n.epoch AND relay.position>=n.position
    WHERE (n.partition_no,n.transaction_id,n.epoch,n.position)=
          (s.partition_no,s.transaction_id,s.original_epoch,s.outbox_position)
      AND n.epoch=s.epoch AND n.xmin=s.event_xid AND r.xmin=n.xmin
      AND (r.account_id,r.role)=(s.account_id,s.role) AND s.payload_state='present'
      AND NOT EXISTS(SELECT FROM editorial.write_basis b
                     WHERE (b.partition_no,b.transaction_id)=(n.partition_no,n.transaction_id))
      AND (
        (s.technical AND n.purpose='identity-receiving-custody'
          AND EXISTS (SELECT FROM semantic.erasure_source_commit c
            WHERE (c.partition_no,c.transaction_id,c.epoch,c.position)=(n.partition_no,n.transaction_id,n.epoch,n.position)
            AND c.xmin=n.xmin AND NOT c.agent_event FOR SHARE)
          AND NOT EXISTS (SELECT FROM core.history_event_consumer c
            WHERE (c.partition_no,c.position,c.event_seq)=(n.partition_no,n.position,0)))
        OR (s.mapping AND n.purpose IN ('mapping','identity-generation-reclaim','bootstrap')
          AND EXISTS (
            SELECT FROM core.history_event_consumer c
            JOIN access.erasure_locator_work w ON w.workflow_id=c.workflow_id AND w.effect=c.consumer
            JOIN semantic.erasure_delivery d ON (d.partition_no,d.source_position)=(c.partition_no,c.position)
            WHERE (c.partition_no,c.position,c.event_seq,c.consumer)=(n.partition_no,n.position,0,'semantic_erasure_locator')
              AND c.state='completed' AND c.coordinate_only AND w.state='done' AND d.complete
              AND (d.original_epoch IS NULL OR d.original_epoch=n.epoch)
            FOR SHARE OF c,w,d)
          AND NOT EXISTS (SELECT FROM core.history_event_consumer c
            WHERE (c.partition_no,c.position,c.event_seq)=(n.partition_no,n.position,0)
              AND c.consumer<>'semantic_erasure_locator'))
      )
    FOR SHARE OF n,r,relay
  ) AS identity_marker
  FROM slot s
), required AS MATERIALIZED (
  SELECT 'command-receipt/v1'::text AS artifact_type, r.command_kind AS producer, r.source_key
  FROM receipts r
  UNION ALL
  SELECT 'outbox-event/v1', o.type, jsonb_build_array(o.outbox_position::text,o.next_event)
  FROM origin o WHERE NOT (o.agent AND o.technical) AND NOT o.identity_marker
), verified AS MATERIALIZED (
  SELECT w.artifact_type
  FROM required r CROSS JOIN origin o
  JOIN core.history_family_watch w ON w.partition_no=o.partition_no AND w.artifact_type=r.artifact_type
    AND w.source_key=r.source_key
  JOIN core.history_locator l ON (l.partition_no,l.artifact_type,l.locator)=(w.partition_no,w.artifact_type,w.locator)
    AND (l.account_route,l.account_id)=(o.account_route,o.account_id)
  JOIN core.history_receiving_proof p ON (p.partition_no,p.account_route,p.account_id,p.artifact_type,p.locator)=
    (l.partition_no,l.account_route,l.account_id,l.artifact_type,l.locator)
  WHERE p.partition_epoch=o.epoch AND p.barrier_version=o.version AND p.barrier_at=o.at
    AND l.state='minimized' AND l.proof_barrier=o.account_id
    AND l.roles & :roles::integer <> 0 AND o.role=:role::text
    AND EXISTS (SELECT FROM core.history_family_definition f WHERE (
        f.family IN ('semantic','zones')
        OR (f.family='access' AND r.producer IN (
          'access.role-grant.create','access.role-grant.change','access.role-grant.revoke',
          'com.rezics.access.role-grant.create.v1','com.rezics.access.role-grant.change.v1',
          'com.rezics.access.role-grant.revoke.v1'))
        OR (f.family='content' AND r.producer='com.rezics.content.authored-field.created.v1'))
      AND f.sources @> jsonb_build_array(jsonb_build_object('artifactType',r.artifact_type,'producer',r.producer)))
  FOR SHARE OF w,l,p
)
UPDATE semantic.erasure_shared_custody c
SET next_event=o.next_event+1, event_count=o.total,
    access_origin=c.access_origin OR EXISTS(SELECT FROM receipts r WHERE r.command_kind IN
      ('access.role-grant.create','access.role-grant.change','access.role-grant.revoke')),
    field_origin=c.field_origin OR o.type='com.rezics.content.authored-field.created.v1',
    state=CASE WHEN o.next_event+1=o.total THEN 'verified' ELSE 'pending' END
FROM origin o
WHERE (c.partition_no,c.account_id,c.role,c.transaction_id,c.outbox_position)=
      (o.partition_no,o.account_id,o.role,o.transaction_id,o.outbox_position)
  AND c.role=:role::text AND c.state='pending' AND c.next_event=o.next_event
  AND (((o.agent OR o.receiver OR o.identity_marker) AND NOT EXISTS(SELECT FROM receipts))
    OR (NOT o.agent AND NOT o.receiver AND NOT o.identity_marker AND (SELECT count(*) FROM receipts)=1
      AND EXISTS(SELECT FROM receipts r WHERE r.position=o.outbox_position AND r.epoch=o.original_epoch
        AND r.payload_state='minimized')
      AND EXISTS(SELECT FROM verified WHERE artifact_type='command-receipt/v1')))
  AND ((o.agent AND o.technical) OR o.identity_marker
    OR (o.payload_state='minimized' AND EXISTS(SELECT FROM verified WHERE artifact_type='outbox-event/v1')))
RETURNING c.next_event;
