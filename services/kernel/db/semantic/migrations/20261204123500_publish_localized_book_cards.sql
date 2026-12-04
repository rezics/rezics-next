-- migrate:up
ALTER TABLE semantic.book_card_publication
  DROP COLUMN publication_release,
  ADD COLUMN publication_release text GENERATED ALWAYS AS (
    (published #>> '{release,head}') || '/' || (published #>> '{release,digest}')
  ) STORED;

-- migrate:down
ALTER TABLE semantic.book_card_publication
  DROP COLUMN publication_release,
  ADD COLUMN publication_release text GENERATED ALWAYS AS (
    (published #>> '{summaryInputs,basis,release,head}') || '/' ||
    (published #>> '{summaryInputs,basis,release,digest}')
  ) STORED;
