UPDATE content.classification_sweep
SET after_thread = :after_thread::uuid, after_board = :after_board::uuid, through_thread = :through_thread::uuid
WHERE scope = :scope::uuid;
