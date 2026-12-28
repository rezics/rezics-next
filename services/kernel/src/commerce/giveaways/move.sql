UPDATE commerce.test_book_entry SET slot=:hole
WHERE book_id=:book AND giveaway_id=:id AND slot=:last;
