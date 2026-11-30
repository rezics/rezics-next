DELETE FROM footprint.entry WHERE route=$1 AND account_id=$2 AND id=$3 AND revision=$4
  RETURNING id,revision;
