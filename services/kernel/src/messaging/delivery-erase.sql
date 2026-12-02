-- unbound: clears one terminal Messaging recipient and cascades their bounded locators.
DELETE FROM messaging.delivery_head WHERE account_id = :account_id::uuid;
