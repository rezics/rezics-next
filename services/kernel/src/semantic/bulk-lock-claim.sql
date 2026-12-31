SELECT subject_id::text AS subject_id, reviewed_game_id::text AS reviewed_game_id, reviewed_game_peer
FROM semantic.external_claim
WHERE route = :route::integer AND source = :source::text AND external_id = :external_id::text
FOR KEY SHARE;
