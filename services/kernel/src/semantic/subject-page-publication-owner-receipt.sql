-- unbound: one active destination, at most 32 distinct first memberships.
-- The monotone owner rows retain tombstones. Confirm only exact originals
-- and take the active head fence used by a no-effect command. A busy or
-- changed head defers the whole decision to the ordinary owner transaction.
SELECT h.epoch AS receipt_epoch
FROM core.partition h
WHERE h.partition_no=$1::integer AND h.write_state='active' AND h.moved_to IS NULL
  AND (h.epoch,h.position)=(SELECT p.epoch,p.position FROM core.partition p WHERE p.partition_no=$1)
  AND $2::integer/16=h.partition_no
  AND NOT EXISTS (
    SELECT FROM semantic.subject_page_owner o
    WHERE (o.route,o.owner_kind,o.owner_key)=($2,'subject',$3::text)
  )
  AND NOT EXISTS (
    SELECT FROM unnest($4::integer[],$5::uuid[],$6::text[],$7::text[],$8::timestamptz[])
      AS i(source_route,subject_id,component_key,event_id,effective_at)
    WHERE (
      SELECT d.source_version=1 AND d.present AND d.event_id=i.event_id
             AND d.evidence='known' AND d.effective_at=i.effective_at
      FROM semantic.subject_page_owner_dependency d
      WHERE (d.route,d.owner_kind,d.owner_key,d.source_route,d.source_subject_id,d.component_key)
          = ($2,'subject',$3,i.source_route,i.subject_id,i.component_key)
      LIMIT 1
    ) IS DISTINCT FROM TRUE
  )
FOR SHARE OF h SKIP LOCKED;
