UPDATE atlas.publication SET
  version=version+1,
  latest=$4,
  published=$5::integer,
  visibility=$6,
  retired=$7,
  updated_at=$8::timestamptz,
  published_at=CASE WHEN $5::integer IS NULL THEN NULL WHEN $9::boolean THEN $8::timestamptz ELSE published_at END
WHERE route=$1 AND id=$2 AND version=$3;
