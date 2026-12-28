INSERT INTO commerce.test_book_command (book_id,account_id,operation,intent)
VALUES (:book,:account,:key,:intent) ON CONFLICT DO NOTHING;
