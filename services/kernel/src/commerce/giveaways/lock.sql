SELECT approval, review, entries, copies, drawn_at::text AS "drawnAt",
       starts_at::text AS "startsAt", ends_at::text AS "endsAt"
FROM commerce.test_book_giveaway
WHERE book_id=:book AND giveaway_id=:id FOR UPDATE;
