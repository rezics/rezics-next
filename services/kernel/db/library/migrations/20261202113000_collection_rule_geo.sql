-- migrate:up
ALTER TABLE library.collection ADD COLUMN rule_geo json;
ALTER TABLE library.collection DROP CONSTRAINT collection_saved_rule, DROP CONSTRAINT collection_saved_rule_source;
ALTER TABLE library.collection
  ADD CONSTRAINT collection_saved_rule CHECK (
      (rule_filter IS NULL AND rule_geo IS NULL AND rule_sort IS NULL AND rule_release_digest IS NULL AND rule_revision = 0)
      OR (membership_kind = 'dynamic' AND builtin_kind IS NULL AND curator_account_id IS NOT NULL
        AND (rule_filter IS NOT NULL OR rule_geo IS NOT NULL)
        AND (rule_filter IS NULL OR jsonb_typeof(rule_filter) = 'object')
        AND (rule_geo IS NULL OR (json_typeof(rule_geo) = 'object' AND octet_length(rule_geo::text) <= 16384
          AND visibility = 'private' AND rule_source = 'catalogue'))
        AND rule_sort IS NOT NULL AND (rule_sort = 'id' OR (rule_sort = 'distance' AND rule_geo IS NOT NULL
          AND rule_geo#>>'{window,kind}' IS NOT DISTINCT FROM 'radius'))
        AND rule_release_digest IS NOT NULL AND (rule_release_digest COLLATE "C") ~ '\Asha256:[0-9a-f]{64}\Z'
        AND octet_length(rule_release_digest) = 71 AND rule_revision > 0)),
  ADD CONSTRAINT collection_saved_rule_source CHECK (
      (rule_filter IS NULL AND rule_geo IS NULL AND rule_source IS NULL)
      OR ((rule_filter IS NOT NULL OR rule_geo IS NOT NULL) AND rule_source IS NOT NULL
        AND rule_source IN ('owner', 'catalogue')));

CREATE OR REPLACE FUNCTION library.minimize_collection_rule() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.curator_account_id IS NULL THEN
    NEW.rule_filter := NULL;
    NEW.rule_geo := NULL;
    NEW.rule_sort := NULL;
    NEW.rule_source := NULL;
    NEW.rule_release_digest := NULL;
    NEW.rule_revision := 0;
  END IF;
  RETURN NEW;
END;
$$;

-- migrate:down
-- Forward only: dropping this column discards saved geography.
