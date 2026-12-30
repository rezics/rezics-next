-- migrate:up
-- The copy publication survives independently. An older publication is
-- eligible for a real receipt and must never be backfilled as acknowledged.
ALTER TABLE public.auth_erasure
  ADD COLUMN acknowledged_control_revision bigint,
  ADD COLUMN acknowledgement_attempted_at timestamp with time zone,
  ADD CONSTRAINT auth_erasure_ack_receipt FOREIGN KEY (id, acknowledged_control_revision)
    REFERENCES public.auth_receiving_work(obligation_id, control_revision);

CREATE INDEX auth_erasure_ack_pending ON public.auth_erasure ((COALESCE(acknowledgement_attempted_at, copies_published_at)), id)
  WHERE original_native_id IS NULL AND source_route IS NULL
    AND copies_published_at IS NOT NULL AND acknowledged_control_revision IS NULL;

-- migrate:down
DO $$ BEGIN
  RAISE EXCEPTION 'Auth acknowledgement progress must survive a rollback';
END $$;
