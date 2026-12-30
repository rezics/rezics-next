SELECT revision, deletion_id AS "deletionId", state = 'deleted' AS deleted,
       coalesce(library.trash_deadline(route, curator_account_id, 'library_collection', collection_id, deletion_id) <= :time::timestamptz, true) AS expired
FROM library.collection
WHERE route = :route::integer AND collection_id = :id::uuid;
