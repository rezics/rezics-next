DELETE FROM content.community_poll_ballot_locator
WHERE route=:route::integer AND account_id=:account_id::uuid AND thread_id=ANY(:ids::uuid[]);
