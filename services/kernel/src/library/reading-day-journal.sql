-- Seek retained sessions before interpreting the two explicit journal dates.
-- No audit time, completion clock, scheduled read or intervening day is evidence.
WITH source AS MATERIALIZED (
  SELECT session_id, state, library_profile_pin, journal_start_year, journal_start_month, journal_start_day,
         journal_finish_year, journal_finish_month, journal_finish_day
  FROM library.progress_session
  WHERE route=:route::integer AND account_id=:account_id::uuid
    AND state<>'retired' AND session_id>:after_id::uuid
  ORDER BY session_id LIMIT :cap::integer
)
SELECT session_id AS id,
       CASE WHEN octet_length(library_profile_pin::text)<=1024 THEN library_profile_pin END AS pin,
       CASE WHEN journal_start_day IS NOT NULL AND
         library.reported_finish_valid(journal_start_year,journal_start_month,journal_start_day)
         THEN to_char(make_date(journal_start_year,journal_start_month,journal_start_day),'YYYY-MM-DD') END AS started,
       CASE WHEN state='completed' AND journal_finish_day IS NOT NULL AND
         library.reported_finish_valid(journal_finish_year,journal_finish_month,journal_finish_day)
         THEN to_char(make_date(journal_finish_year,journal_finish_month,journal_finish_day),'YYYY-MM-DD') END AS finished
FROM source ORDER BY session_id;
