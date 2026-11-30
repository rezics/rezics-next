-- migrate:up
ALTER TABLE achievement.correction
  ALTER COLUMN operator_id DROP NOT NULL,
  ALTER COLUMN request_id DROP NOT NULL,
  ADD CONSTRAINT correction_operator_custody CHECK (
    (operator_id IS NULL) = (request_id IS NULL)
    AND (operator_id IS NOT NULL OR reason = 'Correction note removed.')
  );

CREATE INDEX achievement_correction_operator
  ON achievement.correction (operator_id, account_id, key, sequence)
  WHERE operator_id IS NOT NULL;

CREATE TABLE achievement.erasure_progress (
  account_id uuid PRIMARY KEY,
  phase text NOT NULL DEFAULT 'recipient-corrections' CHECK (phase IN (
    'recipient-corrections', 'proof', 'awards', 'evidence', 'account', 'operator-corrections', 'verify'
  ))
);

-- One owner page and its progress update use the caller's transaction. The current
-- Account tombstone is the admission floor. Fresh writes must hold its conflicting
-- Account fence before the cleanup can be bound into terminal erasure.
CREATE FUNCTION achievement.purge_account_page(target_account uuid)
RETURNS TABLE (status text, changed integer)
LANGUAGE plpgsql AS $$
DECLARE
  account_route integer := get_byte(uuid_send(target_account), 10) * 256 + get_byte(uuid_send(target_account), 11);
  page_limit CONSTANT integer := 50;
  current_phase text;
  next_phase text;
  removed integer;
BEGIN
  PERFORM 1 FROM access.erasure e JOIN access.account a USING (route, account_id)
  WHERE e.route = account_route AND e.account_id = target_account
    AND a.state = 'deleted' AND a.authn_fenced
  FOR UPDATE OF e;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM achievement.erasure_progress p WHERE p.account_id = target_account)
    AND NOT EXISTS (SELECT 1 FROM achievement.account a WHERE a.account_id = target_account)
    AND NOT EXISTS (SELECT 1 FROM achievement.correction c WHERE c.operator_id = target_account)
  THEN
    RETURN QUERY SELECT 'complete'::text, 0;
    RETURN;
  END IF;

  INSERT INTO achievement.erasure_progress(account_id) VALUES (target_account)
  ON CONFLICT (account_id) DO NOTHING;

  SELECT p.phase INTO STRICT current_phase
  FROM achievement.erasure_progress p WHERE p.account_id = target_account FOR UPDATE;

  IF current_phase = 'verify' THEN
    -- Every recipient row has a foreign-key path to this anchor. A separate role
    -- probe covers corrections on surviving accounts, including operator-only accounts.
    IF EXISTS (SELECT 1 FROM achievement.account a WHERE a.account_id = target_account)
      OR EXISTS (SELECT 1 FROM achievement.correction c WHERE c.operator_id = target_account)
    THEN
      RAISE EXCEPTION 'Achievement erasure found residual account data after cleanup';
    END IF;
    DELETE FROM achievement.erasure_progress p WHERE p.account_id = target_account;
    RETURN QUERY SELECT 'complete'::text, 0;
    RETURN;
  END IF;

  CASE current_phase
    WHEN 'recipient-corrections' THEN
      next_phase := 'proof';
      DELETE FROM achievement.correction c USING (
        SELECT account_id, key, sequence FROM achievement.correction
        WHERE account_id = target_account ORDER BY key, sequence LIMIT page_limit FOR UPDATE
      ) page
      WHERE (c.account_id, c.key, c.sequence) = (page.account_id, page.key, page.sequence);
    WHEN 'proof' THEN
      next_phase := 'awards';
      DELETE FROM achievement.proof p USING (
        SELECT account_id, key, source, source_id FROM achievement.proof
        WHERE account_id = target_account ORDER BY key, source, source_id LIMIT page_limit FOR UPDATE
      ) page
      WHERE (p.account_id, p.key, p.source, p.source_id) = (page.account_id, page.key, page.source, page.source_id);
    WHEN 'awards' THEN
      next_phase := 'evidence';
      DELETE FROM achievement.award a USING (
        SELECT account_id, key FROM achievement.award
        WHERE account_id = target_account ORDER BY key LIMIT page_limit FOR UPDATE
      ) page
      WHERE (a.account_id, a.key) = (page.account_id, page.key);
    WHEN 'evidence' THEN
      next_phase := 'account';
      DELETE FROM achievement.evidence e USING (
        SELECT account_id, source, source_id FROM achievement.evidence
        WHERE account_id = target_account ORDER BY source, source_id LIMIT page_limit FOR UPDATE
      ) page
      WHERE (e.account_id, e.source, e.source_id) = (page.account_id, page.source, page.source_id);
    WHEN 'account' THEN
      next_phase := 'operator-corrections';
      DELETE FROM achievement.account a WHERE a.account_id = target_account;
    WHEN 'operator-corrections' THEN
      next_phase := 'verify';
      UPDATE achievement.correction c
      SET operator_id = NULL, request_id = NULL, reason = 'Correction note removed.'
      FROM (
        SELECT account_id, key, sequence FROM achievement.correction
        WHERE operator_id = target_account ORDER BY account_id, key, sequence LIMIT page_limit FOR UPDATE
      ) page
      WHERE (c.account_id, c.key, c.sequence) = (page.account_id, page.key, page.sequence);
  END CASE;
  GET DIAGNOSTICS removed = ROW_COUNT;

  UPDATE achievement.erasure_progress p
  SET phase = CASE WHEN removed < page_limit THEN next_phase ELSE current_phase END
  WHERE p.account_id = target_account;
  RETURN QUERY SELECT 'pending'::text, removed;
END;
$$;

-- migrate:down
-- Forward only. Deleted and minimized account data cannot be recovered.
