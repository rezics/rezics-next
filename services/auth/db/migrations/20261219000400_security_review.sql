-- migrate:up
ALTER TABLE public.auth_security_activity
  ADD COLUMN revision uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN unreviewed boolean NOT NULL DEFAULT true;

-- A concurrent append always supersedes the reviewed snapshot, including two
-- events with identical time and kind at the retention boundary.
CREATE FUNCTION public.auth_security_revision() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  NEW.revision:=gen_random_uuid();
  NEW.unreviewed:=true;
  RETURN NEW;
END $$;

CREATE TRIGGER auth_security_revision BEFORE UPDATE OF events ON public.auth_security_activity FOR EACH ROW EXECUTE FUNCTION public.auth_security_revision();

-- migrate:down
DROP TRIGGER auth_security_revision ON public.auth_security_activity;
DROP FUNCTION public.auth_security_revision();
ALTER TABLE public.auth_security_activity DROP COLUMN unreviewed, DROP COLUMN revision;
