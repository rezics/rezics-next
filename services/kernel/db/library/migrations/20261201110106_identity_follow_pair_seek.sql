-- migrate:up
CREATE INDEX follow_count_pair_identity_seek ON library.follow_count_pair
  (route,target_id,original_id,(((get_byte(uuid_send(account_id),10)*256+get_byte(uuid_send(account_id),11)) >> 4)),account_id)
  WHERE target_type='subject';

-- migrate:down
DROP INDEX library.follow_count_pair_identity_seek;
