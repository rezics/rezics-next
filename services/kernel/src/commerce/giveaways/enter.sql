WITH added AS (
  INSERT INTO commerce.test_book_entry (book_id,giveaway_id,reader_id,ticket,slot)
  VALUES (:book,:id,:reader,:ticket,:slot)
  ON CONFLICT (book_id,giveaway_id,reader_id) DO NOTHING RETURNING slot
)
UPDATE commerce.test_book_giveaway SET entries=entries+1
WHERE book_id=:book AND giveaway_id=:id AND EXISTS (SELECT 1 FROM added);
