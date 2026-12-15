DELETE FROM content.subject_reactor
WHERE route = :route::integer AND subject_id = :subject_id::uuid AND actor_account_id = ANY(:actor_ids::uuid[]);
