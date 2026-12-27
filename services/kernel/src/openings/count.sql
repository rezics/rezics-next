SELECT count(*)::int AS size,
       count(*) FILTER (WHERE booking IS NOT NULL OR preferences->>'until' IS NULL
         OR (preferences->>'until')::bigint>:now::bigint)::int AS live
FROM openings.intent WHERE route=0 AND venue_id=:id AND intent_id IS NOT NULL;
