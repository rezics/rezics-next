-- migrate:up
-- UUIDs have sixteen bytes. The empty value identifies an absent transaction, including for sealed replay.
DO $migration$
DECLARE
  spec record;
  body text;
BEGIN
  FOR spec IN SELECT * FROM (VALUES
    ('semantic.record_erasure_locator(integer,uuid,text,text,bigint,uuid,bigint)'::regprocedure,
     $old$coalesce(l.source_transaction_id::text,'')=coalesce(p_tx::text,'')$old$,
     $new$coalesce(uuid_send(l.source_transaction_id),''::bytea)=coalesce(uuid_send(p_tx),''::bytea)$new$, 2),
    ('semantic.erasure_retained_role_position(integer,uuid,bigint,bigint)'::regprocedure,
     $old$coalesce(r.source_transaction_id::text,'')=p_tx::text$old$,
     $new$coalesce(uuid_send(r.source_transaction_id),''::bytea)=uuid_send(p_tx)$new$, 1)
  ) AS f(signature, prior, replacement, occurrences) LOOP
    body := pg_get_functiondef(spec.signature);
    IF length(body) - length(replace(body, spec.prior, '')) <> spec.occurrences * length(spec.prior) THEN
      RAISE EXCEPTION 'Unexpected erasure origin comparison in %', spec.signature;
    END IF;
    EXECUTE replace(body, spec.prior, spec.replacement);
  END LOOP;
END;
$migration$;

-- migrate:down
DO $migration$
DECLARE
  spec record;
  body text;
BEGIN
  FOR spec IN SELECT * FROM (VALUES
    ('semantic.record_erasure_locator(integer,uuid,text,text,bigint,uuid,bigint)'::regprocedure,
     $old$coalesce(uuid_send(l.source_transaction_id),''::bytea)=coalesce(uuid_send(p_tx),''::bytea)$old$,
     $new$coalesce(l.source_transaction_id::text,'')=coalesce(p_tx::text,'')$new$, 2),
    ('semantic.erasure_retained_role_position(integer,uuid,bigint,bigint)'::regprocedure,
     $old$coalesce(uuid_send(r.source_transaction_id),''::bytea)=uuid_send(p_tx)$old$,
     $new$coalesce(r.source_transaction_id::text,'')=p_tx::text$new$, 1)
  ) AS f(signature, prior, replacement, occurrences) LOOP
    body := pg_get_functiondef(spec.signature);
    IF length(body) - length(replace(body, spec.prior, '')) <> spec.occurrences * length(spec.prior) THEN
      RAISE EXCEPTION 'Unexpected erasure origin comparison in %', spec.signature;
    END IF;
    EXECUTE replace(body, spec.prior, spec.replacement);
  END LOOP;
END;
$migration$;
