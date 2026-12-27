-- Null revision means this holder uses the history lookup.
UPDATE semantic.subject
SET current_facts = current_facts + :delta::integer,
    current_revision = current_revision + 1,
    canonical_name = CASE WHEN :edit_labels::boolean THEN :canonical::nullable(text) ELSE canonical_name END
WHERE route = :route::integer AND subject_id = :subject_id::uuid
  AND current_facts + :delta::integer BETWEEN 0 AND 512
RETURNING current_facts;
