-- migrate:up

-- Only new direct verdicts bind their exact command. Other verdicts cannot prove publisher independence.
ALTER TABLE community.publication ADD COLUMN recorded_transaction_id uuid;

-- Retire the link to the original actor when Community minimizes their attribution.
CREATE OR REPLACE FUNCTION community.guard_publication() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.actor IS NOT NULL AND NEW.actor IS NULL
     AND (to_jsonb(NEW) - 'actor') = (to_jsonb(OLD) - 'actor') THEN
    NEW.recorded_transaction_id := NULL;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Publication records are append-only' USING ERRCODE = '23514';
END;
$$;

-- migrate:down
-- Forward only: retain the exact command binding for publication records.
