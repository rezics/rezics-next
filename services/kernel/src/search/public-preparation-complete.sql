DELETE FROM search.public_preparation
WHERE partition_no=0 AND prefix=:prefix::text AND id=:id::uuid AND revision=:revision::bigint;
