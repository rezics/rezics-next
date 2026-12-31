-- Each arm is a shrinking, ordered prefix including cleared projection slots.
SELECT route,target_id FROM (
  (SELECT route,target_id FROM content.reaction_contribution
   WHERE actor_account_id=:actor_id::uuid ORDER BY route,target_id LIMIT 50)
  UNION
  (SELECT route,subject_id AS target_id FROM content.subject_reactor
   WHERE actor_account_id=:actor_id::uuid ORDER BY route,subject_id LIMIT 50)
) roles ORDER BY route,target_id LIMIT 50;
