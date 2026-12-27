-- One exact original publication and its current opening, independent of asynchronous directory rows.
SELECT t.board_id, t.published_at::text AS published_at, t.publication_place_id AS realm_id,
       p.post_id AS opening_id, p.author_account_id AS opening_author,
       t.accepted_answer_post_id, t.accepted_answer_revision_id, t.classification_opening,
       t.classification_revision, t.answer_selection_id,
       CASE WHEN :for_views::boolean THEN (
         SELECT h.epoch::text || '.' || h.position::text FROM core.partition h WHERE h.partition_no = o.partition_no
       ) END AS activity_source,
       CASE WHEN :for_views::boolean THEN t.approval_lineage ELSE '{}'::jsonb END AS approval_lineage,
       CASE WHEN :for_views::boolean THEN head.subject_ids ELSE '{}'::uuid[] END AS head_subjects,
       CASE WHEN o.type = 'com.rezics.content.thread.classified.v1' THEN ARRAY(
         SELECT choice FROM jsonb_array_elements_text(o.data->'added') AS approved(choice)
         WHERE t.approval_revisions->>choice = o.data->>'revision'
       ) ELSE '{}'::text[] END AS new_approvals,
       CASE WHEN o.type = 'com.rezics.content.thread.classified.v1' THEN ARRAY(
         SELECT choice FROM jsonb_each_text(t.approval_revisions) AS approved(choice, started)
         WHERE started::integer < (o.data->>'revision')::integer
       ) ELSE '{}'::text[] END AS earlier_approvals,
       t.question, t.publication_choices, p.head_revision_id,
       CASE WHEN :for_views::boolean THEN t.publication_lineage ELSE '{}'::jsonb END AS lineage,
       CASE WHEN :for_views::boolean THEN t.classification_choices ELSE '{}'::uuid[] END AS assigned,
       CASE WHEN :for_views::boolean THEN t.title END AS title,
       -- Match the same bounded headline and spoiler-free text as classification-source.sql.
       -- Only return ordinals. Fold each revision once for this recipient's entire selection set.
       CASE WHEN cardinality(:terms::text[]) = 0 THEN '{}'::integer[] ELSE ARRAY(
         WITH prose AS MATERIALIZED (
           SELECT lower(:headline::text) AS title, lower(r.search_text) AS original, lower(head.search_text) AS current_text
         )
         SELECT n::integer
         FROM prose CROSS JOIN unnest(:terms::text[]) WITH ORDINALITY AS queries(term, n)
         WHERE (strpos(prose.original, lower(term)) > 0
                OR (t.publication_title_unchanged AND strpos(prose.title, lower(term)) > 0))
           AND (strpos(prose.current_text, lower(term)) > 0 OR strpos(prose.title, lower(term)) > 0)
       ) END AS matches,
       (t.kind = 'discussion' AND t.visibility = 'published' AND NOT p.author_erased AND p.deleted_at IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM content.post_revision_restriction rr WHERE rr.route = t.route
            AND rr.revision_id IN (p.head_revision_id, r.revision_id) AND rr.lifted_at IS NULL
        )) AS classified,
       head.availability = 'available' AS current_opening,
       -- A later edit cannot add a reference to the original publication.
       CASE WHEN :for_views::boolean THEN ARRAY(
         SELECT DISTINCT id FROM unnest(r.subject_ids) AS refs(id) WHERE id = ANY(head.subject_ids)
       ) ELSE '{}'::uuid[] END AS subjects,
       (t.visibility IN ('published','protected') AND t.availability = 'available'
        AND p.visibility = 'published' AND p.availability = 'available' AND r.availability = 'available') AS active
FROM core.outbox o
JOIN content.thread t ON t.route = :route::integer AND t.thread_id = :thread_id::uuid
JOIN content.post p ON p.route = t.route AND p.thread_id = t.thread_id AND p.post_id = t.first_post_id
JOIN content.revision r ON r.route = p.route AND r.thread_id = p.thread_id AND r.post_id = p.post_id
  AND r.revision_id = t.publication_revision_id
LEFT JOIN content.revision head ON :for_views::boolean
  AND (head.route, head.thread_id, head.post_id, head.revision_id) =
      (p.route, p.thread_id, p.post_id, p.head_revision_id)
WHERE o.partition_no = :partition_no::integer AND o.epoch = :epoch::integer AND o.position = :position::bigint
  AND o.id = :event_id::uuid AND o.type = :event_type::text AND o.payload_state = 'present'
  AND o.subject = (:subject::uuid)::text AND o.data = :payload::jsonb
  AND date_trunc('milliseconds', o.recorded_at) = :occurred_at::timestamptz
  AND t.published_at IS NOT NULL AND (o.subject = p.post_id::text OR t.published_at <= o.recorded_at)
  AND CASE o.type
    WHEN 'com.rezics.content.post.published.v1' THEN
      o.data->>'threadId' = t.thread_id::text AND o.data->>'itemId' = o.subject AND (
        (o.subject = p.post_id::text AND o.data->>'revisionId' = r.revision_id::text
          AND o.data->>'actorId' = p.author_account_id::text)
        OR (:for_views::boolean AND o.subject <> p.post_id::text AND EXISTS (
          SELECT 1 FROM content.post reply
          JOIN content.revision v ON (v.route, v.thread_id, v.post_id) = (reply.route, reply.thread_id, reply.post_id)
          WHERE (reply.route, reply.thread_id, reply.post_id) = (t.route, t.thread_id, :subject::uuid)
            AND v.revision_id = (o.data->>'revisionId')::uuid AND v.availability = 'available'
            AND reply.author_account_id::text = o.data->>'actorId' AND NOT reply.author_erased
            AND reply.deleted_at IS NULL AND reply.visibility IN ('published', 'protected') AND reply.availability = 'available'
        )))
    WHEN 'com.rezics.content.thread.classified.v1' THEN
      :for_views::boolean AND o.subject = t.thread_id::text AND o.data->>'realmId' = t.publication_place_id::text
        AND o.data->>'itemId' = p.post_id::text AND o.data->>'revisionId' = p.head_revision_id::text
        AND t.classification_opening = p.head_revision_id
        AND t.approval_lineage <> '{}'::jsonb
    WHEN 'com.rezics.content.thread.accepted-answer.changed.v1' THEN
      :for_views::boolean AND o.subject = t.thread_id::text AND o.data->>'selectionId' = t.answer_selection_id::text
        AND t.accepted_answer_post_id IS NOT NULL
    ELSE false END
LIMIT 1;
