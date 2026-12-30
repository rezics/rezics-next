WITH accepted AS (
 INSERT INTO content.drive_part(version_id,part_index,object_id) VALUES(:id::uuid,:index::integer,:object::uuid)
 RETURNING version_id
)
UPDATE content.drive_version v SET next_index=next_index+1,hash_state=:checkpoint::nullable(bytea)
FROM accepted WHERE v.id=accepted.version_id;
