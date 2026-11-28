-- migrate:up
-- The reservation's page, child and work comparison are materialized before this call.
-- Preserve the charged child if its dispatch guard refuses the current owner or deadline.
CREATE FUNCTION search.fence_reserved_page(home integer, obs text, execution_id text, page uuid)
RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  UPDATE search.public_filter_execution e SET page_engine_started=true
    WHERE (e.partition_no,e.observation,e.id,e.page_id)=(home,obs,execution_id,page)
      AND e.page_status='dispatched' AND e.page_engine_started IS FALSE;
  RETURN FOUND;
EXCEPTION WHEN check_violation THEN RETURN false;
END
$$;

-- migrate:down
DROP FUNCTION search.fence_reserved_page(integer,text,text,uuid);
