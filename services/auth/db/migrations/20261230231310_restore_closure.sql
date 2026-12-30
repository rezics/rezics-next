-- migrate:up
ALTER TABLE public.auth_restore_generation
  ADD COLUMN declaration_id bigint GENERATED ALWAYS AS IDENTITY UNIQUE;
ALTER TABLE public.auth_restore_live_generation
  ADD COLUMN owner_after bigint NOT NULL DEFAULT 0 CHECK (owner_after >= 0);
ALTER TABLE public.auth_restore_live_work
  ADD COLUMN owner_turn bigint NOT NULL DEFAULT 0 CHECK (owner_turn >= 0),
  ADD COLUMN closure_digest text,
  ADD CONSTRAINT auth_restore_live_work_closure CHECK (
    closure_digest IS NULL OR (state='external' AND closure_digest ~ '^[0-9a-f]{64}$')
  );

-- Receipt installation removes only this incarnation from the active prefix.
CREATE INDEX auth_restore_live_work_custody ON public.auth_restore_live_work(generation,obligation_id)
  WHERE state='external' AND closure_digest IS NULL;

CREATE OR REPLACE FUNCTION public.auth_restore_identity_immutable() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='DELETE' OR NEW.generation IS DISTINCT FROM OLD.generation
    OR NEW.declaration_id IS DISTINCT FROM OLD.declaration_id
    OR (OLD.inventory IS NOT NULL AND NEW.inventory IS DISTINCT FROM OLD.inventory)
    OR (OLD.native_coverage_started AND NOT NEW.native_coverage_started) THEN
    RAISE EXCEPTION 'Auth restore identity is immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.auth_restore_live_immutable() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='DELETE' OR NEW.generation IS DISTINCT FROM OLD.generation THEN
    RAISE EXCEPTION 'Auth live receiver is immutable' USING ERRCODE='23514';
  END IF;
  IF TG_TABLE_NAME='auth_restore_live_generation' THEN
    IF NEW.inventory IS DISTINCT FROM OLD.inventory OR NEW.source_cut_id IS DISTINCT FROM OLD.source_cut_id
      OR NEW.replay_inventory_after<OLD.replay_inventory_after
      OR (OLD.replay_inventory_complete AND NOT NEW.replay_inventory_complete) THEN
      RAISE EXCEPTION 'Auth live inventory binding is immutable' USING ERRCODE='23514';
    END IF;
  ELSIF TG_TABLE_NAME='auth_restore_live_partition' THEN
    IF NEW.partition IS DISTINCT FROM OLD.partition OR NEW.arm IS DISTINCT FROM OLD.arm
      OR NEW.after_ordinal<OLD.after_ordinal OR NEW.revision<>OLD.revision+1 THEN
      RAISE EXCEPTION 'Auth live Source checkpoint is immutable' USING ERRCODE='23514';
    END IF;
  ELSIF NEW.obligation_id IS DISTINCT FROM OLD.obligation_id
    OR (OLD.closure_digest IS NOT NULL AND NEW.closure_digest IS DISTINCT FROM OLD.closure_digest)
    OR NEW.owner_turn<OLD.owner_turn
    OR (OLD.state='external' AND NEW.state<>'external') THEN
    RAISE EXCEPTION 'Auth live native work identity is immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;

DROP INDEX public.auth_erasure_copy_pending;
CREATE INDEX auth_erasure_copy_pending ON public.auth_erasure USING btree (revision, id) WHERE ((original_native_id IS NULL) AND (source_route IS NULL) AND (copies_published_at IS NULL));

DROP INDEX public.auth_erasure_pending;
CREATE INDEX auth_erasure_pending ON public.auth_erasure USING btree (revision, id) WHERE ((original_native_id IS NULL) AND (source_route IS NULL) AND ((native_completed_at IS NULL) OR (native_role_version = 0) OR (phase < 102)));

-- migrate:down
DO $$ BEGIN
    RAISE EXCEPTION 'Restore closure evidence must survive a rollback';
END $$;
