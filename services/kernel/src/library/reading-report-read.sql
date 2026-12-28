-- Keep the diary's full tuple seek, including timestamp microseconds. Bound the
-- source before inspecting measures, even when the entire window is non-books.
WITH page AS MATERIALIZED (
  SELECT route, account_id, journal_finish_year, session_id, subject_id, version_subject_id, started_at, library_profile_pin,
         journal_finish_month, journal_finish_day, journal_assessment_meaning_revision,
         journal_assessment_units, mode, unit, amount, total, additional_measures
  FROM library.progress_session
  WHERE route=:route::integer AND account_id=:account_id::uuid
    AND state='completed' AND journal_finish_year=:year::integer
    AND library.reported_finish_valid(journal_finish_year,journal_finish_month,journal_finish_day)
    AND (started_at,session_id) < (:stamp::text::timestamptz,:id::uuid)
  ORDER BY started_at DESC,session_id DESC LIMIT :cap::integer
)
SELECT p.session_id AS id, p.subject_id AS subject, p.version_subject_id AS version,
       to_char(p.started_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS stamp,
       CASE WHEN octet_length(p.library_profile_pin::text)<=1024 THEN p.library_profile_pin END AS pin,
       p.journal_finish_month AS month, p.journal_finish_day AS day,
       CASE WHEN p.journal_assessment_meaning_revision=1 THEN p.journal_assessment_units END AS score,
       CASE WHEN NOT :classify::boolean THEN NULL
         WHEN EXISTS (
           SELECT 1 FROM library.progress_session prior
           WHERE prior.route=p.route AND prior.account_id=p.account_id
             AND prior.subject_id=p.subject_id AND prior.session_id<>p.session_id AND prior.state='completed'
             AND ((prior.library_profile_pin->>'acceptingType'='schema:Book' AND prior.library_profile_pin->>'profileId'='book.reading') OR
                  (prior.library_profile_pin->>'acceptingType'='bf:Instance' AND prior.library_profile_pin->>'profileId'='book.edition'))
             AND library.reading_finish_edge(prior.journal_finish_year,prior.journal_finish_month,prior.journal_finish_day,true)
                 < library.reading_finish_edge(p.journal_finish_year,p.journal_finish_month,p.journal_finish_day,false)
         ) THEN 'again'
         WHEN NOT EXISTS (
           SELECT 1 FROM library.progress_session prior
           WHERE prior.route=p.route AND prior.account_id=p.account_id
             AND prior.subject_id=p.subject_id AND prior.session_id<>p.session_id AND prior.state='completed'
             AND ((prior.library_profile_pin->>'acceptingType'='schema:Book' AND prior.library_profile_pin->>'profileId'='book.reading') OR
                  (prior.library_profile_pin->>'acceptingType'='bf:Instance' AND prior.library_profile_pin->>'profileId'='book.edition'))
             AND library.reading_finish_edge(prior.journal_finish_year,prior.journal_finish_month,prior.journal_finish_day,false)
                 <= library.reading_finish_edge(p.journal_finish_year,p.journal_finish_month,p.journal_finish_day,true)
         ) THEN 'first'
       END AS repetition,
       measures.pages, measures.seconds, measures.percent, measures.total_pages AS "totalPages"
FROM page p
LEFT JOIN LATERAL (
  SELECT max(a.amount) FILTER (WHERE a.unit='page' AND m.dimension IS NULL) AS pages,
         max(a.total) FILTER (WHERE a.unit='page' AND m.dimension IS NULL) AS total_pages,
         max(a.amount) FILTER (WHERE a.unit='second' AND m.dimension='elapsed_seconds' AND m.precision=0) AS seconds,
         max(a.amount) FILTER (WHERE a.unit='percent' AND m.dimension='percent' AND m.precision=2) AS percent
  FROM (
    SELECT p.unit AS unit,p.amount::text AS amount,p.total::text AS total
    UNION ALL
    SELECT item->>'unit',item->>'amount',item->>'total'
    FROM jsonb_array_elements(p.additional_measures) AS item
  ) a
  JOIN library.reading_insights_progress_meaning m
    ON m.route=p.route AND m.session_id=p.session_id AND m.unit_id=a.unit AND m.mode=p.mode
      AND m.meaning_revision=1 AND m.profile_pin=p.library_profile_pin
  WHERE p.mode='scalar_amount' AND m.identity_kind='none' AND m.structure_kind='none'
) measures ON true
ORDER BY p.started_at DESC,p.session_id DESC;
