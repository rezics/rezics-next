INSERT INTO rating.erasure_page (route, voter_id, page_id, terminal, had_votes)
VALUES (:route::integer, :voter_id::uuid, :page_id::uuid, :terminal::boolean, :had_votes::boolean)
ON CONFLICT (route, voter_id, page_id) DO UPDATE SET had_votes = true,
  role_due = statement_timestamp()
WHERE EXCLUDED.terminal AND rating.erasure_page.terminal AND EXCLUDED.had_votes
  AND NOT rating.erasure_page.had_votes;
