WITH input AS NOT MATERIALIZED (
  SELECT :partition::integer AS partition, :subject_id::uuid AS subject_id
), requested AS MATERIALIZED (
  SELECT route, account_id FROM unnest(:routes::integer[], :account_ids::uuid[]) AS ids(route, account_id)
)
SELECT entry.account_id AS "accountId", entry.state, entry.library_profile_pin AS "profilePin",
       entry.revision, entry.incarnation_id AS "incarnationId"
FROM requested CROSS JOIN input i
CROSS JOIN LATERAL (
  SELECT candidate.account_id, candidate.state, candidate.library_profile_pin,
         candidate.revision, candidate.incarnation_id
  FROM library.entry AS candidate
  WHERE candidate.route = requested.route AND candidate.account_id = requested.account_id
    AND candidate.route >= i.partition * 16 AND candidate.route < (i.partition + 1) * 16
    AND candidate.subject_id = i.subject_id AND candidate.audience = 'public'
  LIMIT 1
) AS entry;
