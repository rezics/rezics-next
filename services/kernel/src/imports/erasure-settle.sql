-- Run only after the Access command commits, including committed replays.
-- A new proof must be observed again even if the previous worker resumes.
UPDATE core.history_family_coverage p SET next_run = 'infinity'::timestamptz
WHERE p.family = 'imports' AND p.phase = 'complete' AND p.account_route = :account_route::integer
  AND p.account_id = :account_id::uuid AND p.proof_id = :proof_id::uuid
  AND p.barrier_at = :barrier_at::text AND p.next_run = :lease::text::timestamptz
  AND EXISTS (SELECT FROM access.erasure_acknowledgement a
     WHERE (a.route,a.account_id) = (p.account_route,p.account_id)
       AND a.participant = 'imports' AND a.outcome = :outcome::text AND a.retained = '[]'::jsonb);
