-- migrate:up
ALTER TABLE search.discovery_population
  DROP CONSTRAINT discovery_population_owner_check,
  ADD CONSTRAINT discovery_population_owner_check
    CHECK (owner IN ('accounts','semantic','collection','review','realm','template'));

-- migrate:down
-- Forward only. Published generations can retain a template population frontier.
