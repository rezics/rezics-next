-- migrate:up
-- An explicit unread boundary is independent of a bookmark and of notice delivery.
CREATE TABLE content.thread_read_frontier (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    post_id uuid NOT NULL,
    include_post boolean NOT NULL,
    version uuid NOT NULL,
    CONSTRAINT thread_read_frontier_account_route_check
      CHECK (route = get_byte(uuid_send(account_id), 10) * 256 + get_byte(uuid_send(account_id), 11)),
    CONSTRAINT thread_read_frontier_post_route_check
      CHECK (substring(uuid_send(thread_id) from 11 for 2) = substring(uuid_send(post_id) from 11 for 2)),
    PRIMARY KEY (route, account_id, thread_id)
);

-- migrate:down
DROP TABLE content.thread_read_frontier;
