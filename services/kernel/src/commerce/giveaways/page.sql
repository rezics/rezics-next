SELECT g.giveaway_id AS id, g.approval, g.review, g.terms, g.copies,
       g.starts_at::text AS "startsAt", g.ends_at::text AS "endsAt", g.entries,
       g.drawn_at::text AS "drawnAt", g.winners, g.claimed,
       e.ticket, e.claimed_at::text AS "claimedAt",
       statement_timestamp()::text AS observed
FROM commerce.test_book_giveaway g
LEFT JOIN commerce.test_book_entry e ON (e.book_id,e.giveaway_id)=(g.book_id,g.giveaway_id)
  AND e.reader_id=:reader::uuid
WHERE g.book_id=:book AND g.giveaway_id=ANY(:ids::text[]);
