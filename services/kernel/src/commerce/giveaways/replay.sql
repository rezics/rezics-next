SELECT intent FROM commerce.test_book_command
WHERE book_id=:book AND account_id=:account AND operation=:key;
