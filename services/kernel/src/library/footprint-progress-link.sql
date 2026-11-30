-- One owner- and target-bound progress occurrence may receive many footprints.
SELECT session_id FROM library.progress_session
WHERE route=:route::integer AND account_id=:account_id::uuid AND session_id=:session_id::uuid
  AND state <> 'retired' AND :subject_id::uuid = ANY(ARRAY[subject_id, version_subject_id])
FOR SHARE;
