-- The current ineligible transition, incoming classification lifecycle and
-- every nonterminal page are independent obligations of the same account.
SELECT p.had_votes AS "hadVotes", p.page_id AS "pageId", p.dispatch_turn::text AS turn,
       CASE WHEN p.role_generation = d.generation THEN p.role_partition ELSE 0 END AS "nextPartition",
       d.generation::text AS generation,
       EXISTS(SELECT FROM core.partition_coverage WHERE singleton AND ready) AS local
FROM rating.erasure_page p
JOIN rating.voter_state v USING (route,voter_id)
JOIN rating.classification_ballot_actor c ON c.route=p.route AND c.actor_id=p.voter_id
JOIN access.erasure e ON e.route=p.route AND e.account_id=p.voter_id
JOIN access.account a ON a.route=p.route AND a.account_id=p.voter_id
JOIN core.history_family_domain d ON d.singleton
JOIN core.partition h ON h.partition_no=(p.route >> 4) AND h.write_state='active' AND h.moved_to IS NULL
WHERE p.route=:route::integer AND p.voter_id=:voter_id::uuid
  AND p.terminal AND p.page_id=v.transition_id AND v.state='ineligible'
  AND c.tombstoned AND c.source_epoch>0 AND c.source_position>0 AND NOT c.eligible AND NOT c.cleanup_pending
  AND e.version=1 AND a.state='deleted' AND a.authn_fenced
  AND NOT EXISTS (SELECT FROM rating.erasure_dispatch q WHERE q.route=p.route AND q.voter_id=p.voter_id)
  AND NOT EXISTS (SELECT FROM rating.erasure_page b
    WHERE b.route=p.route AND b.voter_id=p.voter_id AND NOT b.terminal)
  AND NOT EXISTS (SELECT FROM rating.vote b WHERE b.route=p.route AND b.voter_id=p.voter_id)
  AND NOT EXISTS (SELECT FROM rating.question q WHERE q.personal AND q.owner_id=p.voter_id)
  AND NOT EXISTS (SELECT FROM rating.voter_realm m WHERE m.route=p.route AND m.voter_id=p.voter_id)
LIMIT 1 FOR SHARE OF d, p, v, c, e, a, h;
