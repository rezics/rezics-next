-- migrate:up
ALTER TABLE semantic.book_card_publication
  ADD COLUMN incarnation uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN publication_release text GENERATED ALWAYS AS (
    (published #>> '{summaryInputs,basis,release,head}') || '/' ||
    (published #>> '{summaryInputs,basis,release,digest}')
  ) STORED;

CREATE TABLE semantic.book_card_publication_sweep (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  revision bigint NOT NULL DEFAULT 0 CHECK (revision >= 0),
  after_route integer NOT NULL DEFAULT -1,
  after_subject uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000'
);

INSERT INTO semantic.book_card_publication_sweep DEFAULT VALUES;

-- migrate:down
DROP TABLE semantic.book_card_publication_sweep;
ALTER TABLE semantic.book_card_publication DROP COLUMN publication_release, DROP COLUMN incarnation;
