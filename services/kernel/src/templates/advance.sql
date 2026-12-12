WITH args AS (SELECT $8::timestamptz AS at)
UPDATE templates.creation_template SET
  version=version+1,
  latest=$4,
  published=$5::integer,
  visibility=$6,
  retired=$7,
  updated_at=args.at,
  published_at=CASE WHEN $9::boolean THEN args.at ELSE published_at END
FROM args WHERE route=$1 AND id=$2 AND version=$3;
