-- The command's notebook fence holds this placement and both revisions through commit.
SELECT EXISTS (
  SELECT 1
  FROM content.knowledge_notebook n
  JOIN content.knowledge_placement p ON p.route=n.route AND p.notebook_id=n.notebook_id
  WHERE n.route=:route AND n.notebook_id=:notebook_id
    AND n.structure_revision_id=:structure_revision_id AND n.metadata_revision_id=:metadata_revision_id
    AND p.placement_id=:placement_id AND p.document_id=:document_id
) AS matches;
