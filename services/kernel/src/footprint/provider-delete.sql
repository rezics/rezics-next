DELETE FROM footprint.provider_total WHERE route=$1 AND account_id=$2 AND id=$3 RETURNING id;
