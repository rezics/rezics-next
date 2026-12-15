-- migrate:up
CREATE OR REPLACE FUNCTION community.guard_realm_revision() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF current_setting('community.erasure_account', true) = OLD.author::text
       AND NEW.title = '' AND NEW.summary = ''
       -- BEFORE UPDATE sees the stored context_key only on OLD. Its sole
       -- input context_id must still match, along with every other base field.
       AND (to_jsonb(NEW) - 'title' - 'summary' - 'context_key')
           = (to_jsonb(OLD) - 'title' - 'summary' - 'context_key')
       AND EXISTS (SELECT 1 FROM community.realm
                   WHERE route = OLD.route AND realm_id = OLD.realm_id
                     AND head_revision_id <> OLD.revision_id) THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'Realm revisions are append-only' USING ERRCODE = '23514';
END;
$$;

-- migrate:down
-- Forward only. An earlier guard would prevent required archive erasure.
