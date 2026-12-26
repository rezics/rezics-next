-- migrate:up
-- Title grants have their own native command history. A redundant, non-Context
-- occurrence would keep private account IDs after the last grant was erased.
CREATE OR REPLACE FUNCTION access.classify_non_context_role_provenance() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.resource_type = 'content.manuscript' AND NEW.grant_role = 'content.manuscript.title_editor' THEN
    RETURN NULL;
  END IF;
  NEW.delivery := 'not-applicable';
  RETURN NEW;
END;
$$;

-- migrate:down
CREATE OR REPLACE FUNCTION access.classify_non_context_role_provenance() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  NEW.delivery := 'not-applicable';
  RETURN NEW;
END;
$$;
