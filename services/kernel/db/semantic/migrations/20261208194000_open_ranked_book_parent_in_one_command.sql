-- migrate:up
CREATE FUNCTION semantic.attach_open_ranked_discovery_book_request(
  text, bigint, text, uuid, text, text, text, jsonb, text[], uuid, bigint, text[], text, text, boolean
) RETURNS TABLE(attachment jsonb, rank_consumer text, rank_cut jsonb)
    LANGUAGE plpgsql
    AS $$
DECLARE
  attached record;
  ranked record;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION USING ERRCODE='PFT02', MESSAGE='Book opener requires a fresh rank snapshot';
  END IF;

  SELECT * INTO attached FROM semantic.attach_discovery_book_request(
    $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11
  );
  IF NOT FOUND OR ARRAY[
    attached.registration,attached.consumer,attached.coverage_publication,attached.coverage_generation,
    attached.read_definition,attached.registered_definition
  ] IS DISTINCT FROM $12 THEN
    -- The single command rolls back any mismatched attachment and new claim.
    RAISE EXCEPTION USING ERRCODE='PFT02', MESSAGE='Book opening parent changed';
  END IF;

  -- This volatile command takes a new snapshot after attachment and its lock waits.
  SELECT * INTO ranked FROM search.open_ranked_book_pit_claim(
    attached.registration,$10,attached.consumer,
    floor(extract(epoch FROM clock_timestamp())*1000)::bigint,$13,$3,$14,true
  );
  IF NOT FOUND OR (ranked.consumer IS NULL AND NOT $15) THEN
    RAISE EXCEPTION USING ERRCODE='PFT03', MESSAGE='Book opening rank is unavailable';
  END IF;
  RETURN QUERY SELECT to_jsonb(attached),ranked.consumer,ranked.cut;
END $$;

-- migrate:down
DROP FUNCTION semantic.attach_open_ranked_discovery_book_request(text, bigint, text, uuid, text, text, text, jsonb, text[], uuid, bigint, text[], text, text, boolean);
