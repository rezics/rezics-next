-- Advance the follow frontier only across a classified, actually committed Mapping unit.
-- Old plans and old writers can leave a gap. Later units cannot bridge it.
WITH input AS NOT MATERIALIZED (
  SELECT $1::integer AS home,$2::uuid AS job_id,$3::integer AS unit,
         $4::jsonb AS frontier,$5::jsonb AS change,$6::jsonb AS payload,$7::jsonb AS outputs,$8::uuid AS transaction_id
)
UPDATE semantic.identity_epoch_mapping_head h
SET follow_enrolled_through=CASE
      WHEN h.follow_enrolled_through=h.unit AND EXISTS (
        SELECT 1 FROM semantic.identity_epoch_mapping_plan p
        WHERE (p.partition_no,p.job_id,p.unit)=(h.partition_no,h.job_id,i.unit)
          AND p.follow_classified
      ) THEN i.unit ELSE h.follow_enrolled_through END,
    unit=i.unit,frontier=i.frontier,change=i.change,payload=i.payload,outputs=i.outputs,transaction_id=i.transaction_id
FROM input i
WHERE (h.partition_no,h.job_id)=(i.home,i.job_id) AND h.unit+1=i.unit;
