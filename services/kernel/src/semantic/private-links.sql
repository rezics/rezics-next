-- unbound: a private audience range spans holder partitions for the target inverse; subject and account indexes bound it.
WITH input AS NOT MATERIALIZED (
  SELECT :inbound::boolean AS inbound, :descending::boolean AS descending,
         :moderator::boolean AS moderator,
         :account_id::uuid AS account_id,
         :subject_id::uuid AS subject_id,
         :property::text AS property,
         :cross_property::boolean AS cross_property,
         :after_order::text AS after_order,
         :after_subject::uuid AS after_subject,
         :after_statement::uuid AS after_statement,
         :page_limit::integer AS page_limit
),
-- Restrict the audience before spending any scan slots. Every rejected
-- locator still advances the shared frontier, without fetching its statement.
page AS MATERIALIZED (
  (
    SELECT d.* FROM input CROSS JOIN semantic.statement_disclosure d
    WHERE input.cross_property AND input.inbound AND d.target_id = input.subject_id
      AND NOT d.disclosed AND (input.moderator OR d.account_id = input.account_id)
      AND (d.property, d.subject_id, d.candidate_id) > (input.after_order, input.after_subject, input.after_statement)
    ORDER BY d.property, d.subject_id, d.candidate_id
    LIMIT (SELECT page_limit FROM input)
  ) UNION ALL (
    SELECT d.* FROM input CROSS JOIN semantic.statement_disclosure d
    WHERE NOT input.cross_property AND input.inbound AND d.target_id = input.subject_id
      AND NOT d.disclosed AND (input.moderator OR d.account_id = input.account_id) AND d.property = input.property
      AND (d.source_order_key, d.subject_id, d.candidate_id) >
          (input.after_order COLLATE "C", input.after_subject, input.after_statement)
    ORDER BY d.source_order_key, d.subject_id, d.candidate_id
    LIMIT (SELECT page_limit FROM input)
  ) UNION ALL (
    SELECT d.* FROM input CROSS JOIN semantic.statement_disclosure d
    WHERE NOT input.inbound AND NOT input.descending AND d.subject_id = input.subject_id
      AND NOT d.disclosed AND (input.moderator OR d.account_id = input.account_id) AND d.property = input.property
      AND (d.target_order_key, d.target_id, d.candidate_id) >
          (input.after_order COLLATE "C", input.after_subject, input.after_statement)
    ORDER BY d.target_order_key, d.target_id, d.candidate_id
    LIMIT (SELECT page_limit FROM input)
  ) UNION ALL (
    SELECT d.* FROM input CROSS JOIN semantic.statement_disclosure d
    WHERE NOT input.inbound AND input.descending AND d.subject_id = input.subject_id
      AND NOT d.disclosed AND (input.moderator OR d.account_id = input.account_id) AND d.property = input.property
      AND (d.target_order_key, d.target_id, d.candidate_id) <
          (input.after_order COLLATE "C", input.after_subject, input.after_statement)
    ORDER BY d.target_order_key DESC, d.target_id DESC, d.candidate_id DESC
    LIMIT (SELECT page_limit FROM input)
  )
), checked AS (
  SELECT d.subject_id, d.target_id, d.candidate_id, d.property,
         CASE WHEN input.inbound THEN d.source_order_key ELSE d.target_order_key END AS order_key,
         eligible.slot_id, eligible.source_type, eligible.target_type, eligible.slot_id IS NULL AS suppressed
  FROM input CROSS JOIN page d LEFT JOIN LATERAL (
    SELECT c.slot_id, holder.type AS source_type, target.type AS target_type
    FROM semantic.candidate c
    CROSS JOIN LATERAL (
      SELECT a.mode, a.selection FROM semantic.adoption a
      WHERE a.route = d.route AND a.subject_id = d.subject_id AND a.slot_id = c.slot_id
        AND a.context_id = '00000000-0000-8000-8000-000000000000'::uuid
      ORDER BY a.head DESC LIMIT 1
    ) latest
    JOIN semantic.subject holder ON holder.route = d.route AND holder.subject_id = d.subject_id
    JOIN semantic.subject target ON target.route = get_byte(uuid_send(d.target_id), 10) * 256 + get_byte(uuid_send(d.target_id), 11)
      AND target.subject_id = d.target_id
    WHERE c.route = d.route AND c.subject_id = d.subject_id AND c.candidate_id = d.candidate_id
      AND latest.mode = 'replace'
      AND latest.selection @> jsonb_build_array(jsonb_build_object('candidate', d.candidate_id))
      AND holder.visibility = 'visible' AND target.visibility = 'visible'
      AND NOT EXISTS (SELECT 1 FROM semantic.retraction t
        WHERE t.route = d.route AND t.subject_id = d.subject_id AND t.candidate_id = d.candidate_id)
      AND NOT EXISTS (SELECT 1 FROM semantic.hidden_candidate h
        WHERE h.route = d.route AND h.subject_id = d.subject_id AND h.candidate_id = d.candidate_id)
      AND NOT EXISTS (SELECT 1 FROM semantic.record_lifecycle lifecycle
        WHERE lifecycle.route=d.route AND lifecycle.subject_id=d.subject_id AND lifecycle.candidate_id=d.candidate_id
          AND lifecycle.state IN ('deleted','purging','purged'))
    LIMIT 1
  ) eligible ON true
)
SELECT COALESCE(jsonb_agg(to_jsonb(checked)), '[]'::jsonb) AS entries FROM checked;
