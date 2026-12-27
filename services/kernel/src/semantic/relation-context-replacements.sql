-- Advance by edited Context, including misses, before testing the latest head.
-- A local pin can disappear while its candidate is hidden. Withdrawal still
-- needs its address, even when the replacement no longer contains that pin.
WITH RECURSIVE address AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :subject_id::uuid AS subject_id,
         :slot_id::uuid AS slot_id, :candidate_id::uuid AS candidate_id,
         :global_context::uuid AS global_context
), scope AS MATERIALIZED (
  SELECT s.*, COALESCE(:through::nullable(uuid), (
    SELECT a.context_id FROM semantic.adoption a
    WHERE (a.route, a.subject_id, a.slot_id) = (s.route, s.subject_id, s.slot_id)
    ORDER BY a.context_id DESC LIMIT 1
  )) AS last_context FROM address s
), edited AS (
  -- Skip Global once by key, without walking its possibly long head history.
  SELECT first_context.context_id, (first_context.context_id <> s.global_context)::integer AS ordinal FROM scope s
  CROSS JOIN LATERAL (
    SELECT a.context_id FROM semantic.adoption a
    WHERE (a.route, a.subject_id, a.slot_id) = (s.route, s.subject_id, s.slot_id)
      AND a.context_id > COALESCE(:after::nullable(uuid), '00000000-0000-0000-0000-000000000000'::uuid)
      AND a.context_id <= s.last_context
    ORDER BY a.context_id LIMIT 1
  ) first_context
  UNION ALL
  SELECT next_context.context_id, previous.ordinal + (next_context.context_id <> s.global_context)::integer
  FROM edited previous CROSS JOIN scope s
  CROSS JOIN LATERAL (
    SELECT a.context_id FROM semantic.adoption a
    WHERE (a.route, a.subject_id, a.slot_id) = (s.route, s.subject_id, s.slot_id)
      AND a.context_id > previous.context_id AND a.context_id <= s.last_context
    ORDER BY a.context_id LIMIT 1
  ) next_context
  WHERE :page_size::nullable(integer) IS NULL OR previous.ordinal < :page_size::nullable(integer)
), choices AS (
  SELECT e.context_id AS context_id, s.last_context::text AS last_context,
    registered.context_id IS NOT NULL AS registered, registered.context_route,
    current_head.mode = 'replace' AND EXISTS (
      SELECT FROM jsonb_to_recordset(current_head.selection) AS selected(candidate uuid)
      WHERE selected.candidate = s.candidate_id
    ) AS selected
  FROM edited e CROSS JOIN scope s
  LEFT JOIN LATERAL (
    SELECT r.context_id,
      CASE WHEN :through::nullable(uuid) IS NOT NULL
        THEN get_byte(uuid_send(r.context_id),10) * 256 + get_byte(uuid_send(r.context_id),11)
      END AS context_route
    FROM semantic.relation_context_slot r
    WHERE (r.route, r.subject_id, r.slot_id, r.context_id) = (s.route, s.subject_id, s.slot_id, e.context_id)
    LIMIT 1
  ) registered ON true
  LEFT JOIN LATERAL (
    SELECT a.mode, a.selection FROM semantic.adoption a
    WHERE (a.route, a.subject_id, a.slot_id, a.context_id) = (s.route, s.subject_id, s.slot_id, registered.context_id)
    ORDER BY a.head DESC LIMIT 1
  ) current_head ON true
  WHERE e.context_id <> s.global_context
)
SELECT choice.context_id::text AS context_id, choice.last_context, choice.registered, choice.selected,
  CASE WHEN choice.context_route IS NULL THEN NULL
       WHEN home.write_state IS DISTINCT FROM 'active' THEN 'unavailable'
       WHEN c.state = 'active' OR (c.state = 'deleted' AND c.purge_after > statement_timestamp())
         THEN 'retained' ELSE 'gone' END AS state
FROM choices choice
LEFT JOIN LATERAL (
  SELECT write_state FROM core.partition WHERE partition_no = choice.context_route / 16 LIMIT 1
) home ON true
LEFT JOIN LATERAL (
  SELECT c.state, c.purge_after FROM semantic.context c
  WHERE (c.route, c.context_id) = (choice.context_route, choice.context_id) LIMIT 1
) c ON true
WHERE :page_size::nullable(integer) IS NOT NULL OR (choice.registered AND choice.selected)
ORDER BY choice.context_id;
