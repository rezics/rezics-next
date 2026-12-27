-- A late reply supplies cleanup evidence only. No header, authorization
-- or lease extension is required to record this exact opener's locator.
UPDATE search.collection_visit_pit
SET locator=:locator::text, due=:until::timestamptz
WHERE partition_no=0 AND episode=:episode::uuid AND opener=:lease::uuid
  AND ticket IS NULL AND (locator IS NULL OR (locator=:locator AND due=:until));
