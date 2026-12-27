-- After the structural lock, change both the durable proof and the terminal index
-- in one statement. No changed prefix moves on a lost ticket or partial array.
WITH moved AS (
  UPDATE library.collection_title_index h
  SET state=:state::text, frontier=:frontier::nullable(text), format=:format::text,
      installation=:installation::text, version=version+1,
      revision=revision+CASE WHEN :repair::boolean THEN 1 ELSE 0 END,
      due_at=clock_timestamp()+CASE WHEN :idle::boolean THEN interval '10 minutes' ELSE interval '0' END
  WHERE (route,collection_id,build,version)=(:route::integer,:collection_id::uuid,:build::uuid,:version::text::bigint)
    AND generation=:generation::uuid AND basis=:basis::text AND due_at>clock_timestamp()
    AND state=:prior::text AND state<>'drain' AND publication=:epoch::uuid
    -- Only a pending ticket may establish the immutable pair. Even an empty
    -- repair or audit must still own the exact format and physical pin.
    AND ((state='pending' AND format IS NULL AND installation IS NULL)
      OR (format=:format::text AND installation=:installation::text))
    AND cardinality(:ids::uuid[]) BETWEEN 0 AND 100
    AND cardinality(:ids::uuid[])=cardinality(:encoded::text[])
    AND cardinality(:ids::uuid[])=cardinality(:proofs::text[])
    AND cardinality(:subjects::uuid[])=cardinality(:marks::text[])
    AND EXISTS (SELECT 1 FROM library.collection_title_publication p WHERE p.singleton AND p.epoch=h.publication)
    AND (NOT :idle::boolean OR NOT EXISTS (
      SELECT 1 FROM library.collection_title_interest i WHERE i.build=h.build AND i.dirty IS NOT NULL
    ))
  RETURNING route,collection_id,build
), acknowledged AS (
  UPDATE library.collection_title_interest i SET dirty=NULL
  FROM moved h CROSS JOIN unnest(:subjects::uuid[], :marks::text[]) m(subject,mark)
  WHERE i.build=h.build AND i.subject=m.subject AND i.dirty=m.mark::bigint
  RETURNING true
), applied AS (
  INSERT INTO library.collection_title_key (route,collection_id,build,terminal,name_key,input_proof)
  SELECT h.route,h.collection_id,h.build,k.id,decode(k.encoded,'hex'),decode(k.proof,'hex')
  FROM moved h CROSS JOIN unnest(:ids::uuid[], :encoded::text[], :proofs::text[]) k(id,encoded,proof)
  ON CONFLICT (route,collection_id,build,terminal) DO UPDATE
    SET name_key=excluded.name_key, input_proof=excluded.input_proof
  RETURNING true
)
SELECT EXISTS(SELECT 1 FROM moved) AS moved, (SELECT count(*)::integer FROM applied) AS applied LIMIT 1;
