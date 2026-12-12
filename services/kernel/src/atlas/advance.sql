WITH args AS (
  SELECT $5::integer AS selected_revision,$8::timestamptz AS changed_at
)
UPDATE atlas.publication SET
  version=version+1,
  latest=$4,
  published=args.selected_revision,
  visibility=$6,
  retired=$7,
  updated_at=args.changed_at,
  published_at=CASE WHEN args.selected_revision IS NULL THEN NULL
                    WHEN $9::boolean THEN args.changed_at ELSE published_at END
FROM args
WHERE route=$1 AND id=$2 AND version=$3;
