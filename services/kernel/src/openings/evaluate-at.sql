UPDATE openings.venue SET evaluate_at=:due::nullable(bigint)
WHERE route=0 AND id=:id AND version=:version AND evaluate_at IS DISTINCT FROM :due::nullable(bigint)
  AND (NOT :earliest::boolean OR evaluate_at IS NULL OR evaluate_at>:due::nullable(bigint));
