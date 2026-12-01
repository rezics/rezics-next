SELECT n.route, n.notebook_id, n.owner_account_id, n.subject_id, n.title AS notebook_title, n.structure_revision_id,
       d.document_id, d.head_revision_id, d.current_publication_id, r.revision_id,
       p.placement_id, p.parent_id,
       r.title, r.language, r.canonical_bytes, r.body_sha256, r.licence, r.subject_ids, r.author_account_id, r.reference_manifest, r.copy_provenance
FROM content.knowledge_notebook n
JOIN content.knowledge_document d ON d.route=n.route AND d.notebook_id=n.notebook_id
JOIN content.knowledge_placement p ON p.route=n.route AND p.notebook_id=n.notebook_id AND p.document_id=d.document_id
JOIN content.knowledge_revision r ON r.route=d.route AND r.document_id=d.document_id AND r.revision_id=COALESCE(:revision_id::nullable(uuid),d.head_revision_id)
WHERE n.route=:route AND n.notebook_id=:notebook_id AND d.document_id=:document_id
  AND NOT n.account_erased AND NOT d.account_erased AND d.head_revision_id IS NOT NULL
  AND content.knowledge_document_eligible(d.route,d.document_id);
