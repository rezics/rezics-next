-- migrate:up
CREATE FUNCTION search.write_book_rank_window(
  registration_id text, physical_name text, allocation_uuid text, consumer_wire text,
  build_key text, queried_wire text, covered_wire text, empty_rows_wire text, window_expires bigint,
  grant_key uuid, rank_attempt uuid, request_hash text, parent_hash text, raw_hash text, raw_entries jsonb
) RETURNS boolean
    LANGUAGE plpgsql VOLATILE
    AS $$
DECLARE
  observation_key text := '0:'||build_key;
  expected integer := jsonb_array_length(raw_entries);
  inserted integer;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM search.public_filter_registration r
    JOIN search.public_filter_target t USING (partition_no,physical_target)
    WHERE (r.partition_no,r.id,r.physical_target,r.consumer,t.incarnation)=
      (0,registration_id,physical_name,consumer_wire,allocation_uuid)
      AND r.state='active'
  ) THEN RETURN false; END IF;

  -- Keep the native writes ordered so each trigger can observe the preceding owner row.
  INSERT INTO search.public_filter_prepared
    (partition_no,registration,build,generation,rows,segment_state,raw_count,output_count,raw_exhausted)
  VALUES(0,registration_id,build_key,1,empty_rows_wire,'complete',expected,expected,true);

  INSERT INTO search.public_filter_observation
    (partition_no,observation,registration,queried,covered,expires_at,state,prepared_build,prepared_generation)
  VALUES(0,observation_key,registration_id,queried_wire,covered_wire,window_expires,'open',build_key,1);

  INSERT INTO search.book_rank_window
    (partition_no,observation,grant_id,attempt,request_digest,parent_digest,raw_digest,raw_count)
  VALUES(0,observation_key,grant_key,rank_attempt,request_hash,parent_hash,raw_hash,expected);

  INSERT INTO search.public_filter_preparation_segment
    (partition_no,registration,build,generation,raw_ordinal,output_ordinal,payload)
  SELECT 0,registration_id,build_key,1,entry.raw_ordinal,entry.output_ordinal,entry.payload
  FROM jsonb_to_recordset(raw_entries) entry(raw_ordinal integer,output_ordinal integer,payload jsonb);
  GET DIAGNOSTICS inserted = ROW_COUNT;
  IF inserted <> expected THEN
    RAISE EXCEPTION 'Incomplete retained Book rank window' USING ERRCODE='23514';
  END IF;
  RETURN true;
END $$;

-- migrate:down
DROP FUNCTION search.write_book_rank_window(text, text, text, text, text, text, text, text, bigint, uuid, uuid, text, text, text, jsonb);
