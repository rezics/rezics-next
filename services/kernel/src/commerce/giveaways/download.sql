SELECT g.review FROM commerce.test_book_giveaway g
JOIN commerce.test_book_entry e ON (e.book_id,e.giveaway_id)=(g.book_id,g.giveaway_id)
WHERE g.book_id=:book AND g.giveaway_id=:id AND g.approval=:approval AND g.review=:review
 AND e.reader_id=:reader AND e.ticket=ANY(g.winners) AND e.claimed_at IS NOT NULL
LIMIT 1;
