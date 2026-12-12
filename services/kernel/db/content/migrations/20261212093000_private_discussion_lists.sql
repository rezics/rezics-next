-- migrate:up
-- The stable slot bounds this private inventory even under concurrent inserts.
CREATE TABLE content.discussion_list (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    slot smallint NOT NULL CHECK (slot BETWEEN 1 AND 8),
    version uuid NOT NULL,
    title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 64),
    realm_ids uuid[] NOT NULL CHECK (
        array_ndims(realm_ids) = 1 AND cardinality(realm_ids) BETWEEN 1 AND 4
        AND array_position(realm_ids, NULL) IS NULL
    ),
    CONSTRAINT discussion_list_account_route_check
      CHECK (route = get_byte(uuid_send(account_id), 10) * 256 + get_byte(uuid_send(account_id), 11)),
    PRIMARY KEY (route, account_id, slot)
);

-- migrate:down
DROP TABLE content.discussion_list;
