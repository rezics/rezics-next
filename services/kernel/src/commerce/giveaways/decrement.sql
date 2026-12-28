UPDATE commerce.test_book_giveaway SET entries=entries-1
WHERE book_id=:book AND giveaway_id=:id;
