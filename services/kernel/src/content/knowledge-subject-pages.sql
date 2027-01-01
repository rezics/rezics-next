-- Seek each admitted original before filtering hidden ancestors. Never refill from an unbounded subtree.
WITH candidates AS MATERIALIZED (
  SELECT DISTINCT hit.document_id
  FROM unnest(:originals::uuid[]) AS original(subject_id)
  CROSS JOIN LATERAL (
    SELECT link.document_id FROM content.knowledge_document_subject link
    WHERE link.route=:route::integer AND link.owner_account_id=:owner::uuid AND link.subject_id=original.subject_id
      AND link.document_id>:after_id::uuid
    ORDER BY link.document_id LIMIT :page_size::integer
  ) hit
  ORDER BY hit.document_id LIMIT :page_size::integer
)
SELECT candidate.document_id, current_page.notebook_id, current_page.notebook_title,
       current_page.placement_id, current_page.revision_id, current_page.title, current_page.subject_ids
FROM candidates candidate
LEFT JOIN LATERAL (
  SELECT d.notebook_id, n.title AS notebook_title, p.placement_id, r.revision_id, r.title, r.subject_ids
  FROM content.knowledge_document d
  JOIN content.knowledge_notebook n ON n.route=d.route AND n.notebook_id=d.notebook_id
  JOIN content.knowledge_placement p ON p.route=d.route AND p.notebook_id=d.notebook_id AND p.document_id=d.document_id
  JOIN content.knowledge_revision r ON r.route=d.route AND r.document_id=d.document_id AND r.revision_id=d.head_revision_id
  WHERE d.route=:route::integer AND d.document_id=candidate.document_id AND n.owner_account_id=:owner::uuid
    AND NOT d.account_erased AND NOT n.account_erased AND r.subject_ids && :originals::uuid[]
    AND content.knowledge_document_eligible(d.route,d.document_id)
  LIMIT 1
) current_page ON true
ORDER BY candidate.document_id;
