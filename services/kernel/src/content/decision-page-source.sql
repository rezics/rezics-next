-- An exact retained decision and its current native placement, never target text.
SELECT d.decision_id, d.target_kind, d.target_id, d.action,
       COALESCE(d.manuscript_revision_id, d.revision_id) AS revision_id, r.mode AS post_restriction,
       CASE WHEN d.decider_account_id IS NULL AND d.decided_at + interval '183 days' <= CURRENT_TIMESTAMP
            THEN '' ELSE d.statement END AS statement,
       d.decided_at::text, a.appeal_id, a.outcome, a.resolver_account_id, a.resolver_statement, a.resolved_at::text,
       CASE WHEN d.target_kind = 'thread' THEN t.author_account_id
            WHEN d.target_kind = 'post' THEN p.author_account_id
            WHEN d.target_kind = 'manuscript' THEN m.author_account_id END AS author_account_id,
       CASE WHEN d.target_kind = 'thread' THEN t.thread_id
            WHEN d.target_kind = 'post' THEN p.thread_id END AS thread_id,
       COALESCE(t.interactive_pilot, parent.interactive_pilot, false) AS interactive_pilot,
       CASE WHEN d.target_kind = 'board' THEN true
            WHEN d.target_kind = 'manuscript' THEN m.availability='available' AND opening.availability='available'
            WHEN d.target_kind = 'thread' THEN t.availability = 'available'
            ELSE p.availability = 'available' AND parent.availability = 'available' END AS available,
       jsonb_build_array(
         d.route, d.decision_id, d.target_kind, d.target_id, d.action, d.manuscript_revision_id, d.revision_id, r.mode, d.statement,
         d.decider_account_id, d.decided_at, d.security_revision, d.recorded_transaction_id, d.board_id,
         a.appeal_id, a.decision_id, a.appellant_account_id, a.statement, a.thread_id, a.board_id,
         a.created_at, a.outcome, a.resolver_account_id, a.resolver_statement, a.resolved_at,
         CASE d.target_kind
           WHEN 'manuscript' THEN jsonb_build_array(d.manuscript_revision_id,m.catalogue_id,m.document_id,
             m.author_account_id,m.security_revision,m.visibility,m.availability,m.author_erased,
             opening.security_revision,opening.availability,opening.author_erased)
           WHEN 'board' THEN jsonb_build_array(b.board_id, b.security_revision, b.visibility)
           WHEN 'thread' THEN jsonb_build_array(t.thread_id, t.author_account_id, t.board_id, t.first_post_id,
                                               t.security_revision, t.visibility, t.availability)
           ELSE jsonb_build_array(p.post_id, p.author_account_id, p.thread_id, p.reply_to_post_id,
                                  p.head_revision_id, p.security_revision, p.visibility, p.availability,
                                  parent.thread_id, parent.board_id, parent.first_post_id,
                                  parent.security_revision, parent.visibility, parent.availability)
         END
       )::text AS witness
FROM content.moderation_decision d
LEFT JOIN content.post_revision_restriction r
  ON r.route=d.route AND r.decision_id=d.decision_id AND r.revision_id=d.revision_id AND r.post_id=d.target_id
LEFT JOIN content.moderation_appeal a ON a.route = d.route AND a.decision_id = d.decision_id
LEFT JOIN content.publication_policy b
  ON d.target_kind = 'board' AND b.route = d.route AND b.board_id = d.target_id
LEFT JOIN content.manuscript m ON m.route=d.route AND m.document_id=d.manuscript_id
LEFT JOIN content.manuscript opening
  ON opening.route=m.route AND opening.catalogue_id=m.catalogue_id
    AND opening.document_id=m.catalogue_id AND opening.author_account_id=m.author_account_id
LEFT JOIN content.thread t
  ON d.target_kind = 'thread' AND t.route = d.route AND t.thread_id = d.target_id
LEFT JOIN content.post p
  ON d.target_kind = 'post' AND p.route = d.route AND p.post_id = d.target_id
LEFT JOIN content.thread parent
  ON d.target_kind = 'post' AND parent.route = p.route AND parent.thread_id = p.thread_id
WHERE d.route = :route::integer AND d.decision_id = :decision_id::uuid
  AND ((d.target_kind = 'board' AND b.board_id IS NOT NULL)
    -- The live author's case survives explicit document or Book erasure.
    -- A terminal source is unavailable to any other decision reader.
    OR (d.target_kind = 'manuscript' AND NOT m.author_erased AND NOT opening.author_erased
        AND NOT EXISTS (
          SELECT FROM content.erasure_fence f
          WHERE f.route=m.route AND f.account_id=m.author_account_id AND f.closed_at IS NOT NULL
        ))
    OR (d.target_kind = 'thread' AND t.thread_id IS NOT NULL)
    OR (d.target_kind = 'post' AND p.post_id IS NOT NULL AND parent.thread_id IS NOT NULL));
