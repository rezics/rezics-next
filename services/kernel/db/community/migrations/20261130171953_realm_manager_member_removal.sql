-- migrate:up

ALTER TABLE community.realm_membership_operation
  DROP CONSTRAINT realm_membership_operation_kind_check,
  DROP CONSTRAINT realm_membership_operation_check2,
  ADD CONSTRAINT realm_membership_operation_kind_check
    CHECK (kind IN ('join', 'leave', 'removal', 'manager_removal')),
  ADD CONSTRAINT realm_membership_operation_check2
    CHECK ((kind = 'join' AND reservation_id IS NULL AND ban_id IS NULL)
      OR (kind = 'leave' AND reservation_id IS NOT NULL AND ban_id IS NULL AND member_account_id = initiator_account_id)
      OR (kind = 'removal' AND reservation_id IS NOT NULL AND ban_id IS NOT NULL)
      OR (kind = 'manager_removal' AND reservation_id IS NOT NULL AND ban_id IS NULL AND member_account_id <> initiator_account_id));

-- migrate:down
-- Forward only: accepted removals must remain available to their durable workflow.
