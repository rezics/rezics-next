-- Recheck the exact one-position withdrawal at a later owner observation.
SELECT 1
FROM jsonb_to_record(($1)::jsonb) witness(home integer,epoch integer,"position" bigint,
  route integer,id uuid,visibility text,revision bigint,command bigint)
JOIN search.public_filter_coverage_baseline base
  ON (base.partition_no,base.registration,base.bootstrap,base.source_home,base.source_epoch)=(0,$2::text,$3::uuid,witness.home,witness.epoch)
  AND base.source_position+1=witness.position
JOIN core.partition source ON source.partition_no=witness.home AND source.epoch=witness.epoch AND source.write_state='active'
JOIN semantic.public_filter_privacy_head h ON (h.partition_no,h.owner_epoch,h.position)=(witness.home,witness.epoch,witness.position)
  AND NOT h.population_fenced
JOIN search.discovery_copy copy ON (copy.route,copy.source_id,copy.prefix,copy.generation,copy.kind)=
  (witness.route,witness.id,$4::text,$5::bigint,'schema:Book')
  AND (copy.book_withdrawal_epoch,copy.book_withdrawal_position,copy.book_withdrawal_revision,copy.book_withdrawal_command)=
      (witness.epoch,witness.position,witness.revision,witness.command)
  AND copy.deleted AND copy.settled
JOIN semantic.subject own ON (own.route,own.subject_id,own.security_revision,own.visibility)=(witness.route,witness.id,witness.revision,witness.visibility)
  AND own.type='schema:Book'
WHERE (
    SELECT count(*)=1 AND bool_and(changed.source_home=witness.home AND changed.acknowledged_position=base.source_position
      AND semantic.public_filter_book_withdrawal_covers(changed,$3::uuid,jsonb_build_array(($1)::jsonb)))
    FROM semantic.public_filter_effective_homes($2::text,$3::uuid,NULL,2) changed
  )
  AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_pending WHERE live AND input_key=ANY($6::text[]))
  AND NOT semantic.public_filter_population_is_fenced()
