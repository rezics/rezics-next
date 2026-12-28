WITH delivery AS (
  UPDATE commerce.test_book_entry e SET claimed_at=clock_timestamp()
  WHERE book_id=:book AND giveaway_id=:id AND reader_id=:reader AND ticket=:ticket
    AND claimed_at IS NULL
    AND EXISTS (
      SELECT 1 FROM commerce.test_book_giveaway g
      WHERE g.book_id=:book AND g.giveaway_id=:id AND e.ticket=ANY(g.winners)
    )
  RETURNING ticket
)
UPDATE commerce.test_book_giveaway SET claimed=claimed+1
WHERE book_id=:book AND giveaway_id=:id AND EXISTS (SELECT 1 FROM delivery);
