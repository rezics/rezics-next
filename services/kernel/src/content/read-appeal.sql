SELECT a.*, d.target_kind, d.target_id, COALESCE(d.manuscript_revision_id,d.revision_id) AS revision_id,
       to_char(a.resolved_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS notice_resolved_at,
       r.mode AS post_restriction, d.statement AS decision_statement, d.decider_account_id,
       (d.target_kind<>'manuscript' OR EXISTS (
         SELECT FROM content.manuscript m JOIN content.manuscript opening USING (route,catalogue_id,author_account_id)
         WHERE m.route=d.route AND m.document_id=d.target_id AND m.document_id=a.manuscript_id
           AND opening.document_id=m.catalogue_id
           -- A live case does not imply a restorable manuscript.
           AND NOT m.author_erased AND NOT opening.author_erased
           AND NOT EXISTS (SELECT FROM content.erasure_fence f
             WHERE f.route=m.route AND f.account_id=m.author_account_id AND f.closed_at IS NOT NULL)
       )) AS source_live
FROM content.moderation_appeal a
JOIN content.moderation_decision d ON d.route = a.route AND d.decision_id = a.decision_id
LEFT JOIN content.post_revision_restriction r
  ON r.route=d.route AND r.decision_id=d.decision_id AND r.revision_id=d.revision_id AND r.post_id=d.target_id
WHERE a.route = :route::integer AND a.appeal_id = :appeal_id::uuid;
