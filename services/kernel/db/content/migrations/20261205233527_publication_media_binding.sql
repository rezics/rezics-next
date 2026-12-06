-- migrate:up

ALTER TABLE content.media
  ADD COLUMN reservation_place_id uuid,
  ADD COLUMN reservation_subject_id uuid,
  ADD CONSTRAINT media_publication_binding_check CHECK (
    (reservation_place_id IS NULL AND reservation_subject_id IS NULL)
    OR (purpose = 'post-image' AND reservation_board_id IS NOT NULL
      AND reservation_place_id IS NOT NULL AND reservation_subject_id IS NOT NULL)
  );

-- migrate:down
-- Reservations for a place-native opening must retain both identifiers.
