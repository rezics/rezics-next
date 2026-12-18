UPDATE templates.creation_template SET
  version=version+1,
  latest=:latest,
  published=:published::nullable(integer),
  visibility=:visibility,
  retired=:retired,
  updated_at=:at::timestamptz,
  published_at=CASE WHEN :publish::boolean THEN :at::timestamptz ELSE published_at END
WHERE route=:route AND id=:id AND version=:version;
