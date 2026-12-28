UPDATE commerce.test_book_giveaway g
SET drawn_at=clock_timestamp(), winners=ARRAY(
  SELECT ticket FROM commerce.test_book_entry
  WHERE book_id=:book AND giveaway_id=:id AND slot=ANY(:slots::integer[])
  ORDER BY ticket
)
WHERE g.book_id=:book AND g.giveaway_id=:id AND g.drawn_at IS NULL;
