SELECT id,revision FROM footprint.entry WHERE route=$1 AND account_id=$2 AND origin_id=$3 AND deletion_id IS NULL;
