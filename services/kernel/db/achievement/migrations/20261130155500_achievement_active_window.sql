-- migrate:up
ALTER TABLE achievement.definition
  ADD COLUMN starts_on date,
  ADD COLUMN ends_on date,
  ADD CONSTRAINT definition_active_dates_check CHECK (
    (starts_on IS NULL AND ends_on IS NULL)
    OR (
      starts_on IS NOT NULL AND ends_on IS NOT NULL
      AND starts_on >= DATE '0001-01-01'
      AND starts_on <= ends_on
      AND ends_on <= DATE '9999-12-31'
    )
  );

-- migrate:down
-- Forward only. Dates are part of the exact immutable definition version.
