INSERT INTO semantic.external_claim
  (route, source, external_id, reviewed_game_id, reviewed_game_peer, recorded_transaction_id)
VALUES
  (:route::integer, :source::text, :external_id::text, :subject_id::uuid, :peer_id::text, :transaction_id::uuid);
