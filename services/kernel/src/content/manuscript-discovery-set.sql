INSERT INTO content.manuscript_discovery(route,catalogue_id,revision_id,decision_id,title_key)
VALUES (:route::integer,:catalogue_id::uuid,:revision_id::uuid,:decision_id::uuid,:title_key::nullable(bytea))
ON CONFLICT (route,catalogue_id) DO UPDATE SET
  revision_id=EXCLUDED.revision_id, decision_id=EXCLUDED.decision_id, title_key=EXCLUDED.title_key;
