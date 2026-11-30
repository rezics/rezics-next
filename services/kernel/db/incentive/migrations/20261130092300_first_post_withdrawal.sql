-- migrate:up
ALTER TABLE incentive.first_post ADD COLUMN withdrawal_event_id uuid;

-- migrate:down
ALTER TABLE incentive.first_post DROP COLUMN withdrawal_event_id;
