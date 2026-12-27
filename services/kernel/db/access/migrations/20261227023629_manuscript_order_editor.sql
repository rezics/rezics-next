-- migrate:up
-- Both private manuscript assignments already have native command history.
-- Keep their direct account associations out of Context delivery records.
CREATE OR REPLACE FUNCTION access.classify_non_context_role_provenance() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.resource_type = 'content.manuscript'
     AND NEW.grant_role IN ('content.manuscript.title_editor', 'content.manuscript.order_editor') THEN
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
  IF NEW.resource_type = 'content.manuscript' AND NEW.grant_role = 'content.manuscript.title_editor' THEN
    RETURN NULL;
  END IF;
  NEW.delivery := 'not-applicable';
  RETURN NEW;
END;
$$;
