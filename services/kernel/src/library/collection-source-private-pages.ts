// Fixed statements, each taking a single indexed parent and returning at most 100 rows.
export const privatePages = [
  `WITH keys AS (SELECT generation,canonical_subject_id,stored_subject_id,driver,fact_id
    FROM library.canonical_source_reference WHERE route=$1 AND collection_id=$2
    ORDER BY generation,canonical_subject_id,stored_subject_id,driver,fact_id LIMIT 100)
   DELETE FROM library.canonical_source_reference r USING keys k WHERE r.route=$1 AND r.collection_id=$2
    AND (r.generation,r.canonical_subject_id,r.stored_subject_id,r.driver,r.fact_id)=
        (k.generation,k.canonical_subject_id,k.stored_subject_id,k.driver,k.fact_id)`,
  // Materialized Everything can keep the same ID as a former logical generation.
  `WITH keys AS (SELECT generation,canonical_subject_id,stored_subject_id,label_id
    FROM library.identity_scope_label_absence WHERE route=$1 AND collection_id=$2
    ORDER BY generation,canonical_subject_id,stored_subject_id,label_id LIMIT 100)
   DELETE FROM library.identity_scope_label_absence a USING keys k WHERE a.route=$1 AND a.collection_id=$2
    AND (a.generation,a.canonical_subject_id,a.stored_subject_id,a.label_id)=
        (k.generation,k.canonical_subject_id,k.stored_subject_id,k.label_id)`,
  `DELETE FROM library.canonical_source_head WHERE route=$1 AND collection_id=$2`,
  `WITH keys AS (SELECT generation FROM library.canonical_source_generation
    WHERE route=$1 AND collection_id=$2 ORDER BY generation LIMIT 100)
   DELETE FROM library.canonical_source_generation r USING keys k
    WHERE r.route=$1 AND r.collection_id=$2 AND r.generation=k.generation`,
  // Erasure follows the full primary key, including detached historical bindings.
  `WITH keys AS (SELECT source_fence FROM library.canonical_source_scope
    WHERE route=$1 AND collection_id=$2 ORDER BY source_fence LIMIT 100)
   DELETE FROM library.canonical_source_scope r USING keys k
    WHERE r.route=$1 AND r.collection_id=$2 AND r.source_fence=k.source_fence`,
  `WITH keys AS (SELECT generation,basis_digest,canonical_subject_id,stored_subject_id,driver,fact_id
    FROM library.canonical_source_fact WHERE route=$1 AND collection_id=$2
    ORDER BY generation,basis_digest,canonical_subject_id,stored_subject_id,driver,fact_id LIMIT 100)
   DELETE FROM library.canonical_source_fact r USING keys k WHERE r.route=$1 AND r.collection_id=$2
    AND (r.generation,r.basis_digest,r.canonical_subject_id,r.stored_subject_id,r.driver,r.fact_id)=
        (k.generation,k.basis_digest,k.canonical_subject_id,k.stored_subject_id,k.driver,k.fact_id)`,
  `DELETE FROM library.canonical_source_state WHERE route=$1 AND collection_id=$2`,
  `WITH keys AS (SELECT generation,subject_id FROM library.collection_publication_staging_evidence
    WHERE route=$1 AND collection_id=$2 ORDER BY generation,subject_id LIMIT 100)
   DELETE FROM library.collection_publication_staging_evidence r USING keys k
    WHERE r.route=$1 AND r.collection_id=$2 AND r.generation=k.generation AND r.subject_id=k.subject_id`,
  `WITH keys AS (SELECT generation FROM library.collection_publication_staging_seal
    WHERE route=$1 AND collection_id=$2 ORDER BY generation LIMIT 100)
   DELETE FROM library.collection_publication_staging_seal r USING keys k
    WHERE r.route=$1 AND r.collection_id=$2 AND r.generation=k.generation`,
  `WITH keys AS (SELECT generation FROM library.collection_publication_staging
    WHERE route=$1 AND collection_id=$2 ORDER BY generation LIMIT 100)
   DELETE FROM library.collection_publication_staging r USING keys k
    WHERE r.route=$1 AND r.collection_id=$2 AND r.generation=k.generation`,
] as const;
