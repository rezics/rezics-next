-- Advance the follow frontier only across a classified, actually committed Mapping unit.
-- Old plans and old writers can leave a gap. Later units cannot bridge it.
UPDATE semantic.identity_epoch_mapping_head h
SET follow_enrolled_through=CASE
      WHEN h.follow_enrolled_through=h.unit AND EXISTS (
        SELECT 1 FROM semantic.identity_epoch_mapping_plan p
        WHERE (p.partition_no,p.job_id,p.unit)=(h.partition_no,h.job_id,$3)
          AND p.follow_classified
      ) THEN $3 ELSE h.follow_enrolled_through END,
    unit=$3,frontier=$4,change=$5,payload=$6,outputs=$7,transaction_id=$8
WHERE (h.partition_no,h.job_id)=($1,$2) AND h.unit+1=$3;
