-- migrate:up

ALTER TABLE content.media
  DROP CONSTRAINT media_publication_binding_check,
  DROP COLUMN reservation_board_id,
  ADD CONSTRAINT media_publication_binding_check CHECK (
    (reservation_place_id IS NULL AND reservation_subject_id IS NULL)
    OR (purpose = 'post-image' AND reservation_place_id IS NOT NULL)
  );

-- migrate:down
-- Opening media has no Board reservation.
