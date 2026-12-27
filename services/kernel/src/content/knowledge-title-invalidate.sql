UPDATE content.knowledge_notebook SET title_revision_id=DEFAULT
WHERE route=:route AND notebook_id=:notebook_id;
