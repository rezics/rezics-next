DELETE FROM commerce.test_book_entry
WHERE book_id=:book AND giveaway_id=:id AND reader_id=:reader AND ticket=:ticket
RETURNING slot;
