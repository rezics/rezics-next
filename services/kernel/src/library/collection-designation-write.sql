INSERT INTO library.collection_designation AS head
  (route, target_id, catalogue, revision_id, target_revision, purpose, issuer_id)
VALUES (:route::integer, :target_id::uuid, :catalogue::boolean, :revision_id::uuid,
        :target_revision::integer, :purpose::nullable(text), :issuer_id::nullable(uuid))
ON CONFLICT (route, target_id, catalogue) DO UPDATE
SET revision_id = EXCLUDED.revision_id, target_revision = EXCLUDED.target_revision,
    purpose = EXCLUDED.purpose, issuer_id = EXCLUDED.issuer_id
WHERE head.revision_id = :expected_revision::nullable(uuid)
RETURNING revision_id;
