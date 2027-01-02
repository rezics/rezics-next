-- Read only. Run on the migrated disposable database outside the timed window.
-- The receipt checks committed_mix against the offline model in mixed-record-placement.mjs.
-- Secondary rows never increase the 100 logical objects or the ten indexed Subjects.
WITH mix(kind, units, indexed, expected_common_rows) AS (
  VALUES
    ('book', 6, true, 14), ('cited_subject', 4, true, 5),
    ('thread_with_opening', 4, false, 3), ('reply', 20, false, 2), ('retained_post_revision', 10, false, 1),
    ('active_vote', 40, false, 1), ('private_checkpoint', 12, false, 2),
    ('adoption', 2, false, 2), ('chapter_release', 2, false, 2)
), components(kind, relation, copies, variant, populated) AS (
  -- Add only the named nullable fixed fields populated on each copy of this row.
  VALUES
    ('book', 'semantic.subject'::regclass, 1, 'common', '{first_book_listing_transaction_id,current_revision}'::text[]),
    ('book', 'semantic.revision', 1, 'common', '{}'),
    ('book', 'semantic.record_source_set', 1, 'common', '{route}'),
    ('book', 'semantic.record_source_set_member', 1, 'common', '{route}'),
    ('book', 'semantic.fact', 1, 'common', '{}'),
    ('book', 'semantic.term_head', 1, 'common', '{}'),
    -- The revision has an author grant. Only the Subject carries the initial ballot.
    ('book', 'access.resource_initialization', 1, 'common', '{creator_id,initialized_at}'),
    ('book', 'access.resource_initialization', 1, 'common',
      '{creator_id,initialized_at,ballot_role_at,ballot_role_key,ballot_role_transaction}'),
    ('book', 'access.resource_role_grant', 1, 'common', '{}'),
    ('book', 'semantic.search_selection_state', 1, 'common', '{}'),
    ('book', 'semantic.subject_page_publication', 1, 'common', '{public_effective_at}'),
    ('book', 'semantic.subject_page_change', 1, 'common', '{effective_at}'),
    ('book', 'semantic.subject_page_component', 1, 'common', '{effective_at}'),
    ('book', 'semantic.erasure_provenance', 1, 'common', '{}'),
    -- One original at commit. The alternative counts only mandatory fields of the expanded rows.
    ('book', 'semantic.erasure_original', 1, 'committed', '{}'),
    ('book', 'semantic.erasure_locator', 15, 'expanded', '{}'),
    ('book', 'semantic.erasure_source_record', 15, 'expanded', '{}'),
    -- Each cited Subject retains a physical candidate. Two Realm adoptions share the Subject evidence.
    ('cited_subject', 'semantic.subject', 1, 'common', '{}'),
    ('cited_subject', 'semantic.revision', 1, 'common', '{}'),
    ('cited_subject', 'semantic.fact', 1, 'common', '{}'),
    ('cited_subject', 'semantic.term_head', 1, 'common', '{}'),
    ('cited_subject', 'semantic.candidate', 1, 'common', '{}'),
    ('thread_with_opening', 'content.thread', 1, 'common', '{first_post_id}'),
    ('thread_with_opening', 'content.post', 1, 'common', '{}'),
    ('thread_with_opening', 'content.revision', 1, 'common', '{}'),
    ('reply', 'content.post', 1, 'common', '{}'),
    ('reply', 'content.revision', 1, 'common', '{}'),
    ('retained_post_revision', 'content.revision', 1, 'common', '{}'),
    ('active_vote', 'content.reaction', 1, 'common', '{}'),
    -- Exactly one target UUID. A document target has the same width as this post target.
    ('private_checkpoint', 'library.hosted_reading', 1, 'common', '{target_post_id}'),
    ('private_checkpoint', 'library.hosted_reading_fence', 1, 'common', '{}'),
    ('adoption', 'community.publication', 1, 'common', '{actor}'),
    ('adoption', 'community.publication_head', 1, 'common', '{}'),
    ('chapter_release', 'content.hosted_version_revision', 1, 'common', '{}'),
    ('chapter_release', 'content.hosted_structure_revision', 1, 'common', '{source_revision_id}')
), totals AS (
  SELECT c.kind,
    sum(copies) FILTER (WHERE variant = 'common') AS common_rows,
    sum(copies) FILTER (WHERE variant <> 'expanded') AS committed_rows,
    sum(copies) FILTER (WHERE variant <> 'committed') AS expanded_rows,
    sum(copies * width) FILTER (WHERE variant = 'common') AS common_bytes,
    sum(copies * width) FILTER (WHERE variant <> 'expanded') AS committed_bytes,
    sum(copies * width) FILTER (WHERE variant <> 'committed') AS expanded_bytes,
    count(DISTINCT (relation, populated)) = count(*)
      AND bool_and((width > 0 AND matched = cardinality(populated)
        AND variant IN ('common', 'committed', 'expanded')
        AND copies = CASE WHEN variant = 'expanded' THEN 15 ELSE 1 END) IS TRUE) AS covered
  FROM components c
  -- Even a relation with no eligible columns must reach the coverage check.
  CROSS JOIN LATERAL (
    SELECT sum(a.attlen) AS width, count(*) FILTER (WHERE a.attname::text = ANY(c.populated)) AS matched
    FROM pg_catalog.pg_attribute a
    WHERE a.attrelid = c.relation AND a.attnum > 0 AND NOT a.attisdropped
      AND a.attlen > 0 AND a.attgenerated <> 'v'
      AND (a.attnotnull OR a.attname::text = ANY(c.populated))
  ) attrs
  GROUP BY c.kind
), basket AS (
  SELECT sum(units) AS units, sum(units) FILTER (WHERE indexed) AS documents,
    sum(units * common_rows)::bigint AS common_rows,
    sum(units * committed_rows)::bigint AS committed_rows,
    sum(units * expanded_rows)::bigint AS expanded_rows,
    sum(units * common_bytes)::bigint AS common_bytes,
    sum(units * committed_bytes)::bigint AS committed_bytes,
    sum(units * expanded_bytes)::bigint AS expanded_bytes,
    jsonb_object_agg(kind, jsonb_build_array(units, committed_rows, committed_bytes)) AS committed_mix
  FROM mix FULL JOIN totals USING (kind)
  -- Return no estimate for an incomplete catalogue, unmatched kind or changed denominator.
  HAVING count(*) = 9 AND count(DISTINCT kind) = 9 AND sum(units) = 100
    AND sum(units) FILTER (WHERE indexed) = 10
    AND bool_and((covered AND indexed = (kind IN ('book', 'cited_subject'))
      AND units > 0 AND common_rows = expected_common_rows
      AND committed_rows = common_rows + CASE WHEN kind = 'book' THEN 1 ELSE 0 END
      AND expanded_rows = common_rows + CASE WHEN kind = 'book' THEN 30 ELSE 0 END) IS TRUE)
), populations(records) AS (
  VALUES (1000000000::bigint), (3000000000::bigint), (10000000000::bigint)
)
SELECT records, records / units * documents AS documents_per_subject_projection,
       records / units * common_rows AS rows_without_book_inventory,
       records / units * common_bytes AS floor_without_book_inventory_bytes,
       records / units * committed_rows AS committed_listed_rows,
       records / units * committed_bytes AS fixed_floor_bytes,
       records / units * expanded_rows AS expanded_listed_rows,
       records / units * expanded_bytes AS expanded_fixed_bytes,
       records / units * committed_bytes > 1099511627776 AS rejects_nominal_tib,
       committed_mix
FROM basket CROSS JOIN populations
WHERE records % units = 0
ORDER BY records;
