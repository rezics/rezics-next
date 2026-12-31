INSERT INTO rating.erasure_dispatch (route,voter_id,transition_id,populations)
VALUES (:route::integer,:voter_id::uuid,:transition_id::uuid,:populations::uuid[]);
