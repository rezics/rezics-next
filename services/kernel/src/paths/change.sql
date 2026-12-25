UPDATE paths.binding SET retired=:retired,is_primary=:is_primary,revision=revision+1
WHERE route=:route AND namespace_id=:namespace_id AND path=:path AND NOT retired
RETURNING revision;
