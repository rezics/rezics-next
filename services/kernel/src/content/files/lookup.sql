SELECT CASE WHEN :access::text='review' AND EXISTS(
  SELECT FROM content.drive_link l WHERE l.id=:id::uuid AND :principal::nullable(uuid) IN (l.owner_id,l.principal_id)
) THEN NULL ELSE content.drive_lookup(:owner::nullable(uuid),:access,:op::text,:id,:at::text::timestamptz) END AS item;
