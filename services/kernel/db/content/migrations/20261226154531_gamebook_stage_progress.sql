-- migrate:up
CREATE OR REPLACE FUNCTION content.guard_hosted_publication_staging_binding() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  progress CONSTANT text[] := ARRAY[
    'status', 'input_version', 'input_count', 'input_frozen_version',
    'input_frontier', 'settled_input_count', 'candidate_count', 'duplicate_input_count',
    'unknown_input_count', 'target_observation_count', 'source_frontier', 'source_exhausted',
    'language_occurrence_count', 'gamebook_frontier',
    'closure_frontier', 'closure_checked_count', 'closure_missing_count', 'failure', 'sealed_at'
  ];
BEGIN
  IF (to_jsonb(NEW) - progress) IS DISTINCT FROM (to_jsonb(OLD) - progress) THEN
    RAISE EXCEPTION 'Hosted publication staging binding is immutable' USING ERRCODE = '23514';
  END IF;
  -- Only the closed membership pass may advance or exhaust this cursor.
  -- The entry, source, owner and expected publication remain pinned.
  IF NEW.gamebook_frontier IS DISTINCT FROM OLD.gamebook_frontier AND (
    OLD.status <> 'ready' OR NEW.status <> 'ready' OR OLD.gamebook_frontier IS NULL
    OR (NEW.gamebook_frontier IS NOT NULL AND NEW.gamebook_frontier <= OLD.gamebook_frontier)
  ) THEN
    RAISE EXCEPTION 'Invalid Gamebook validation progress' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

-- migrate:down
CREATE OR REPLACE FUNCTION content.guard_hosted_publication_staging_binding() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF (to_jsonb(NEW) - 'status' - 'input_version' - 'input_count' - 'input_frozen_version'
        - 'input_frontier' - 'settled_input_count' - 'candidate_count' - 'duplicate_input_count'
        - 'unknown_input_count' - 'target_observation_count' - 'source_frontier' - 'source_exhausted'
        - 'language_occurrence_count'
        - 'closure_frontier' - 'closure_checked_count' - 'closure_missing_count' - 'failure' - 'sealed_at')
     IS DISTINCT FROM
     (to_jsonb(OLD) - 'status' - 'input_version' - 'input_count' - 'input_frozen_version'
        - 'input_frontier' - 'settled_input_count' - 'candidate_count' - 'duplicate_input_count'
        - 'unknown_input_count' - 'target_observation_count' - 'source_frontier' - 'source_exhausted'
        - 'language_occurrence_count'
        - 'closure_frontier' - 'closure_checked_count' - 'closure_missing_count' - 'failure' - 'sealed_at') THEN
    RAISE EXCEPTION 'Hosted publication staging binding is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
