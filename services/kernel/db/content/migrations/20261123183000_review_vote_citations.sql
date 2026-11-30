-- migrate:up
CREATE FUNCTION content.valid_review_citations(stored jsonb) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE STRICT AS $$
DECLARE
  citations jsonb := CASE WHEN jsonb_typeof(stored) = 'object' THEN jsonb_build_array(stored) ELSE stored END;
  citation jsonb;
  questions text[] := '{}';
BEGIN
  IF jsonb_typeof(citations) <> 'array' THEN RETURN false; END IF;
  IF jsonb_array_length(citations) NOT BETWEEN 1 AND 5 THEN
    RETURN false;
  END IF;
  FOR citation IN SELECT value FROM jsonb_array_elements(citations) LOOP
    IF jsonb_typeof(citation) <> 'object' THEN RETURN false; END IF;
    IF NOT citation ?& ARRAY['questionId','units','revision']
       OR citation - ARRAY['questionId','units','revision'] <> '{}'::jsonb
       OR jsonb_typeof(citation->'questionId') <> 'string'
       OR citation->>'questionId' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
       OR citation->>'questionId' = ANY(questions)
       OR jsonb_typeof(citation->'units') <> 'number' OR citation->>'units' !~ '^(0|[1-9][0-9]{0,3})$'
       OR jsonb_typeof(citation->'revision') <> 'number' OR citation->>'revision' !~ '^[1-9][0-9]{0,9}$' THEN
      RETURN false;
    END IF;
    IF (citation->>'units')::numeric > 4096 OR (citation->>'revision')::numeric > 2147483647 THEN
      RETURN false;
    END IF;
    questions := array_append(questions, citation->>'questionId');
  END LOOP;
  RETURN true;
END;
$$;
ALTER TABLE content.revision DROP CONSTRAINT revision_vote_citation_check;
ALTER TABLE content.revision ADD CONSTRAINT revision_vote_citation_check CHECK (content.valid_review_citations(vote_citation));

-- migrate:down
-- Forward only. Immutable historical revisions may contain several citations.
