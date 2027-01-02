SELECT page_id AS "pageId",
       work_id AS "workId",
       generation::text AS generation,
       digest,
       transaction_id AS "transactionId",
       checkpoint,
       terminal,
       mode,
       obligation_id AS "obligationId",
       mapping_digest AS "mappingDigest"
FROM rating.identity_repair_receipt r
WHERE route = $1::integer AND voter_id = $2::uuid
ORDER BY r.generation, page_id;
