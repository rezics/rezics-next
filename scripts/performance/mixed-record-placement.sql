-- Read only. Run against the migrated disposable database, outside the timed window.
-- One basket is 100 logical objects. Secondary records never increase the denominator.
-- Shared evidence stays on the Subject even when two Realms adopt it.
WITH mix(kind, units, indexed) AS (
  VALUES
    ('book', 6, true), ('cited_subject', 4, true),
    ('thread_with_opening', 4, false), ('reply', 20, false), ('retained_post_revision', 10, false),
    ('active_vote', 40, false), ('private_checkpoint', 12, false),
    ('adoption', 2, false), ('chapter_release', 2, false)
), components(kind, relation, copies) AS (
  VALUES
    -- Minimum footprint of one authored Book with one label, using the retained birth inventory case.
    ('book', 'semantic.subject'::regclass, 1),
    ('book', 'semantic.revision', 1),
    ('book', 'semantic.record_source_set', 1),
    ('book', 'semantic.record_source_set_member', 1),
    ('book', 'semantic.fact', 1),
    ('book', 'semantic.term_head', 1),
    ('book', 'access.resource_initialization', 2),
    ('book', 'semantic.erasure_locator', 15),
    ('book', 'semantic.erasure_source_record', 15),
    -- Deliberately omit variable citations, linked works and inventory of other Subject types.
    ('cited_subject', 'semantic.subject', 1),
    ('cited_subject', 'semantic.revision', 1),
    ('cited_subject', 'semantic.fact', 1),
    ('cited_subject', 'semantic.term_head', 1),
    ('cited_subject', 'semantic.candidate', 1),
    ('thread_with_opening', 'content.thread', 1),
    ('thread_with_opening', 'content.post', 1),
    ('thread_with_opening', 'content.revision', 1),
    ('reply', 'content.post', 1),
    ('reply', 'content.revision', 1),
    ('retained_post_revision', 'content.revision', 1),
    ('active_vote', 'content.reaction', 1),
    ('private_checkpoint', 'library.hosted_reading', 1),
    ('private_checkpoint', 'library.hosted_reading_fence', 1),
    ('adoption', 'community.publication', 1),
    ('adoption', 'community.publication_head', 1),
    ('chapter_release', 'content.hosted_version_revision', 1)
), fixed AS (
  -- Include nullable fixed fields populated in the single-label authored fixture.
  SELECT c.kind, c.relation, c.copies, sum(a.attlen) AS width
  FROM components c
  JOIN pg_attribute a ON a.attrelid = c.relation
    AND a.attnum > 0 AND NOT a.attisdropped AND a.attlen > 0 AND a.attgenerated <> 'v'
    AND (a.attnotnull
      OR (c.relation = 'semantic.record_source_set_member'::regclass AND a.attname = 'route')
      OR (c.relation = 'access.resource_initialization'::regclass AND a.attname IN ('creator_id','initialized_at')))
  GROUP BY c.kind, c.relation, c.copies
), totals AS (
  SELECT kind, units, indexed, sum(copies * width) AS bytes,
    sum(copies * width) FILTER (WHERE relation IN
      ('semantic.erasure_locator'::regclass, 'semantic.erasure_source_record'::regclass)) AS inventory
  FROM fixed JOIN mix USING (kind)
  GROUP BY kind, units, indexed
), basket AS (
  SELECT sum(units) AS units, sum(units) FILTER (WHERE indexed) AS documents,
    sum(units * bytes) AS fixed_bytes, sum(units * inventory) AS inventory_bytes,
    jsonb_object_agg(kind, jsonb_build_array(units, bytes)) AS cost
  FROM totals
), populations(records) AS (
  VALUES (1000000000::bigint), (3000000000::bigint), (10000000000::bigint)
)
SELECT records, records * documents / units AS documents_per_subject_projection,
       records * (fixed_bytes - inventory_bytes) / units AS floor_without_book_inventory_bytes,
       records * fixed_bytes / units AS fixed_floor_bytes,
       records * fixed_bytes / units > 1099511627776 AS rejects_nominal_tib,
       cost AS units_and_fixed_bytes_per_object
FROM basket CROSS JOIN populations
ORDER BY records;
