-- migrate:up
-- One current UTC slot per automatic task. Domain cursors own unfinished work.
CREATE TABLE semantic.maintenance_slot (
    task text PRIMARY KEY CHECK (task IN ('book_cards','context_directory','identity_scopes')),
    slot bigint NOT NULL CHECK (slot >= 0)
);

-- migrate:down
DROP TABLE semantic.maintenance_slot;
