-- An expanded slot may have a review decision without any adoption. An empty compact slot can have a past.
SELECT
  (SELECT d.revision FROM semantic.acceptance_current d
   WHERE d.route=:route::integer AND d.subject_id=:subject_id::uuid AND d.context_id=:context_id::uuid
     AND d.slot_id=:slot_id::uuid ORDER BY d.revision DESC LIMIT 1) AS decision,
  (SELECT f.operation FROM semantic.fact f
   WHERE f.route=:route::integer AND f.subject_id=:subject_id::uuid AND f.slot_id=:slot_id::uuid
   ORDER BY f.log_seq LIMIT 1) AS first_operation;
