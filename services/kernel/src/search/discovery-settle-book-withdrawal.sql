-- Use the Subject owner's last privacy receipt for this key. It must be the same
-- command that withdrew the Book, and the validated external delete must cover
-- that command. Other causes still settle the copy without conferring a receipt.
WITH input(route,id,prefix,generation,copy_position,index_uuid,incarnation) AS (
  VALUES ($1::integer,$2::uuid,$3::text,$4::bigint,$5::bigint,$6::text,$7::uuid)
), reduction AS MATERIALIZED (
  SELECT own.owner_epoch,own.position,s.security_revision,basis.position AS command_position
  FROM input i
  JOIN core.partition owner ON owner.partition_no=i.route/16 AND owner.write_state='active'
  JOIN semantic.public_filter_privacy_subject own
    ON (own.partition_no,own.subject_id,own.route,own.owner_epoch)=(owner.partition_no,i.id,i.route,owner.epoch)
  JOIN semantic.public_filter_privacy_log log
    ON (log.partition_no,log.owner_epoch,log.position)=(own.partition_no,own.owner_epoch,own.position)
  JOIN semantic.subject s ON (s.route,s.subject_id)=(i.route,i.id)
    AND s.type='schema:Book' AND s.visibility IN ('hidden','taken_down')
  JOIN editorial.write_basis basis
    ON (basis.partition_no,basis.transaction_id,basis.epoch)=(log.partition_no,log.transaction_id,log.owner_epoch)
    AND basis.position<=i.copy_position
  JOIN core.outbox event
    ON (event.partition_no,event.position,event.event_seq,event.epoch)=(basis.partition_no,basis.position,0,basis.epoch)
    AND event.type='com.rezics.subject.visibility_changed.v1' AND event.subject=i.id::text
    AND event.data->>'id'=event.subject AND event.data->>'visibility'=s.visibility
    AND event.data->>'security_revision'=s.security_revision::text
  WHERE log.cause='subject' AND log.affected=log.impacts
    AND log.affected=jsonb_build_array(jsonb_build_object('kind','subject','route',i.route,'subject',i.id))
)
UPDATE search.discovery_copy c
SET settled=true,book_withdrawal_epoch=r.owner_epoch,book_withdrawal_position=r.position,
  book_withdrawal_revision=r.security_revision,book_withdrawal_command=r.command_position
FROM input i JOIN search.discovery_generation g ON (g.partition_no,g.prefix,g.generation)=(0,i.prefix,i.generation)
  AND (g.index_uuid,g.incarnation)=(i.index_uuid,i.incarnation)
LEFT JOIN reduction r ON true
WHERE (c.route,c.source_id,c.prefix,c.generation,c.kind,c.position)=
  (i.route,i.id,i.prefix,i.generation,'schema:Book',i.copy_position)
  AND c.deleted
  AND (c.settled,c.book_withdrawal_epoch,c.book_withdrawal_position,c.book_withdrawal_revision,c.book_withdrawal_command)
    IS DISTINCT FROM (true,r.owner_epoch,r.position,r.security_revision,r.command_position);
