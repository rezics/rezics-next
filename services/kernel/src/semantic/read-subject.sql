-- Drive every probe from the requested subject key. A join onto current_term_fact
-- can expand the view into a sequential scan of semantic.fact as unrelated history grows.
WITH input AS NOT MATERIALIZED (
  SELECT route, :subject_id::uuid AS subject_id, (route / 16) AS partition_no
  FROM (SELECT :route::integer AS route) AS requested
), policy AS NOT MATERIALIZED (
  SELECT :probe_global_properties::boolean AS probe_global_properties,
         :public_detail::boolean AS public_detail,
         :include_term_sources::boolean AS include_term_sources
)
SELECT s.subject_id::text AS id, s.type, account.account_id::text AS account,
       s.security_revision::text AS security_revision,
       redirect.target::text AS redirect, COALESCE(s.current_revision, latest.revision) AS revision,
       CASE WHEN s.current_revision IS NULL THEN latest.release ELSE s.current_release END AS release,
       s.has_global_properties, s.has_members, s.has_published_book_summary,
       r.revision AS fact_revision, r.release AS fact_release, r.native AS native_revision,
       -- Alias values share a term head. Transmit its Source on the head's first fact only.
       CASE WHEN policy.include_term_sources AND f.log_seq = f.first_seq THEN r.source END AS fact_source,
       f.slot_id::text AS slot_id, f.log_seq, f.operation, f.kind,
       f.language, f.property, f.statement_id::text AS statement_id, f.body
FROM input CROSS JOIN policy
JOIN LATERAL (
  SELECT subject.subject_id, subject.type, subject.security_revision, subject.current_release,
         CASE WHEN pg_current_xact_id_if_assigned() IS NULL THEN subject.current_revision END AS current_revision,
         CASE WHEN policy.probe_global_properties THEN
           (CASE WHEN policy.public_detail THEN
             -- An expansion alone creates no public value. An assertion, a Global adoption
             -- or a current Global rejection can feed the ordinary scalar resolver.
             EXISTS (
               SELECT FROM semantic.fact AS asserted
               WHERE (asserted.route, asserted.subject_id) = (subject.route, subject.subject_id)
                 AND asserted.kind = 'statement' AND asserted.operation = 'assert'
                 AND asserted.statement_id IS NOT NULL
             ) OR EXISTS (
               SELECT FROM semantic.adoption AS adopted
               WHERE (adopted.route, adopted.subject_id) = (subject.route, subject.subject_id)
                 AND adopted.context_id = '00000000-0000-8000-8000-000000000000'::uuid
             ) OR EXISTS (
               SELECT FROM semantic.acceptance_current AS rejected
               WHERE (rejected.route, rejected.subject_id) = (subject.route, subject.subject_id)
                 AND rejected.context_id = '00000000-0000-8000-8000-000000000000'::uuid
                 AND rejected.verdict = 'reject'
             )
           ELSE EXISTS (
             SELECT FROM semantic.fact AS property_fact
             WHERE (property_fact.route, property_fact.subject_id) = (subject.route, subject.subject_id)
               AND property_fact.kind = 'statement'
           ) END) OR EXISTS (
             SELECT FROM semantic.outbound_link AS property_link
             WHERE (property_link.route, property_link.subject_id) = (subject.route, subject.subject_id)
               AND property_link.present AND property_link.relation
           )
         END AS has_global_properties,
         EXISTS (
           SELECT FROM semantic.merge_member AS member
           WHERE (member.route, member.subject_id) = (subject.route, subject.subject_id)
         ) AS has_members,
         CASE WHEN policy.public_detail AND subject.type = 'schema:Book' THEN EXISTS (
           SELECT FROM semantic.book_card_publication AS card
           WHERE (card.route, card.subject_id) = (subject.route, subject.subject_id)
             AND card.published IS NOT NULL
         ) END AS has_published_book_summary
  -- The named generic plan needs an ordered, closed UUID range to seek both primary-key columns.
  -- With simple equality it can filter every Subject sharing the route through the erasure index.
  FROM semantic.subject AS subject
  WHERE subject.route = input.route
    AND subject.subject_id BETWEEN input.subject_id AND input.subject_id
    AND subject.visibility = 'visible'
    AND subject.route >= input.partition_no * 16
    AND subject.route < (input.partition_no + 1) * 16
  ORDER BY subject.subject_id
  LIMIT 1
) AS s ON true
LEFT JOIN LATERAL (
  SELECT agent.account_id
  FROM semantic.account_agent_subject AS agent
  WHERE agent.route = input.route AND agent.subject_id = input.subject_id
    AND agent.route >= input.partition_no * 16
    AND agent.route < (input.partition_no + 1) * 16
  LIMIT 1
) AS account ON true
LEFT JOIN LATERAL (
  SELECT redirect_row.target FROM semantic.redirect AS redirect_row
  WHERE redirect_row.route = input.route AND redirect_row.subject_id = input.subject_id
    AND redirect_row.route >= input.partition_no * 16
    AND redirect_row.route < (input.partition_no + 1) * 16
  ORDER BY redirect_row.sequence DESC
  LIMIT 1
) AS redirect ON true
LEFT JOIN LATERAL (
  -- Placeholder holders have no verified revision or release.
  SELECT revision_row.revision, revision_row.release FROM semantic.revision AS revision_row
  WHERE s.current_revision IS NULL AND revision_row.route = input.route AND revision_row.subject_id = input.subject_id
    AND revision_row.route >= input.partition_no * 16
    AND revision_row.route < (input.partition_no + 1) * 16
  ORDER BY revision_row.revision DESC
  LIMIT 1
) AS latest ON true
LEFT JOIN LATERAL (
  SELECT fact.slot_id, fact.log_seq, fact.operation, fact.kind, fact.language, fact.property,
         fact.statement_id, fact.body, fact.recorded_transaction_id, fact.first_seq
  FROM (
    SELECT current_term.slot_id, current_term.log_seq, current_term.operation, current_term.kind,
           current_term.language, current_term.property, current_term.statement_id, current_term.body,
           current_term.recorded_transaction_id, head.first_seq
    FROM (
      SELECT slot_id, first_seq, support_transaction_id
      FROM semantic.term_head
      WHERE route = input.route AND subject_id = input.subject_id AND active
      OFFSET 0
    ) AS head
    JOIN LATERAL (
      SELECT term.slot_id, term.log_seq, term.operation, term.kind,
             term.language, term.property, term.statement_id, term.body,
             head.support_transaction_id AS recorded_transaction_id
      FROM semantic.fact AS term
      WHERE term.route = input.route AND term.subject_id = input.subject_id
        AND term.slot_id = head.slot_id AND term.log_seq >= head.first_seq
        AND term.kind <> 'statement' AND term.operation = 'assert'
        AND term.route >= input.partition_no * 16
        AND term.route < (input.partition_no + 1) * 16
      OFFSET 0
    ) AS current_term ON true
    OFFSET 0
  ) AS fact
) AS f ON true
LEFT JOIN LATERAL (
  SELECT revision_row.revision, revision_row.release, revision_row.source,
         (revision_row.source IS NULL OR revision_row.source = 'null'::jsonb) AS native
  FROM semantic.revision AS revision_row
  WHERE revision_row.route = input.route AND revision_row.subject_id = input.subject_id
    AND revision_row.recorded_transaction_id = f.recorded_transaction_id
    AND revision_row.route >= input.partition_no * 16
    AND revision_row.route < (input.partition_no + 1) * 16
  OFFSET 0
  LIMIT 1
) AS r ON true
ORDER BY f.slot_id, f.log_seq;
