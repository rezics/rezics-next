-- migrate:up
CREATE FUNCTION semantic.write_initial_book_body(
  p_home integer, p_route integer, p_subject uuid, p_tx uuid, p_revision integer, p_members jsonb, p_facts jsonb,
  p_routes integer[], p_targets uuid[], p_homes integer[], p_candidates uuid[]
) RETURNS TABLE(generation text, readiness text, change_position text, completed_position text,
  public_effective_at text, evidence text, witnesses jsonb, direct boolean)
LANGUAGE plpgsql AS $$
DECLARE
  previous_subject text;
  counted boolean := false;
  page semantic.subject_page_publication;
BEGIN
  IF p_home IS DISTINCT FROM p_route / 16 OR (p_members IS NULL) <> (p_facts IS NULL)
    OR cardinality(p_targets)>256 OR cardinality(p_candidates)>512
    OR cardinality(p_routes)<>cardinality(p_targets) OR cardinality(p_homes)<>cardinality(p_targets) THEN
    RAISE EXCEPTION 'Invalid initial Book Page inputs' USING ERRCODE='23514';
  END IF;

  -- Documents and non-native writers have already appended their members and facts.
  IF p_facts IS NOT NULL THEN
    IF jsonb_array_length(p_facts) NOT BETWEEN 1 AND 256 THEN
      RAISE EXCEPTION 'Invalid initial Book Fact count' USING ERRCODE='23514';
    END IF;
    PERFORM semantic.append_record_source_set(p_home,p_tx,p_revision,p_members);
    previous_subject := current_setting('semantic.initial_label_subject',true);
    PERFORM set_config('semantic.initial_label_subject',p_subject::text,true);
    INSERT INTO semantic.fact (
      route,subject_id,slot_id,log_seq,operation,kind,language,property,statement_id,body,
      recorded_transaction_id,release,relation
    )
    SELECT p_route,p_subject,f.slot_id,f.log_seq,f.operation,f.kind,f.language,f.property,f.statement_id,
           f.body,p_tx,f.release,coalesce(f.relation,false)
    FROM jsonb_to_recordset(p_facts) AS f(
      slot_id uuid, log_seq integer, operation text, kind text, language text,
      property text, statement_id uuid, body jsonb, release text, relation boolean
    );
    -- Only the verified canonical close consumes the visibility increment.
    counted := current_setting('semantic.initial_label_subject',true)='';
    PERFORM set_config('semantic.initial_label_subject',coalesce(previous_subject,''),true);
  END IF;

  IF NOT counted THEN
    UPDATE semantic.partition_subjects SET visible=visible+1 WHERE partition_no=p_home;
    IF NOT FOUND THEN RAISE EXCEPTION 'Missing initial Book home'; END IF;
  END IF;
  INSERT INTO semantic.subject_page_publication (route,subject_id,readiness)
    VALUES (p_route,p_subject,'ready')
    ON CONFLICT (route,subject_id) DO UPDATE SET readiness='ready'
    RETURNING * INTO STRICT page;
  PERFORM semantic.seal_record_source_set(p_home,p_tx,p_revision);

  -- Read after the Fact triggers, including any newly attached Page Source.
  -- Keep direct visibility and redirect checks for every target.
  RETURN QUERY
  SELECT page.generation::text,page.readiness,page.change_position::text,page.completed_position::text,
         page.public_effective_at::text,page.evidence,page.witnesses,
         NOT EXISTS (
           SELECT FROM unnest(p_routes,p_targets,p_homes) AS target(route,id,home)
           LEFT JOIN LATERAL (
             SELECT s.subject_id FROM semantic.subject s
             WHERE (s.route,s.subject_id)=(target.route,target.id)
               AND s.route>=target.home*16 AND s.route<(target.home+1)*16 AND s.visibility='visible'
             LIMIT 1
           ) visible ON true
           LEFT JOIN LATERAL (
             SELECT r.target FROM semantic.redirect r
             WHERE (r.route,r.subject_id)=(target.route,target.id)
               AND r.route>=target.home*16 AND r.route<(target.home+1)*16
             ORDER BY r.sequence DESC LIMIT 1
           ) redirect ON true
           WHERE visible.subject_id IS NULL OR redirect.target IS NOT NULL
         ) AND NOT EXISTS (
           SELECT FROM unnest(p_candidates) AS candidate(id)
           CROSS JOIN LATERAL (
             SELECT FROM semantic.subject_page_source s
             WHERE (s.route,s.subject_id,s.candidate_id)=(p_route,p_subject,candidate.id)
               AND s.route>=p_home*16 AND s.route<(p_home+1)*16
             LIMIT 1
           ) owner
         );
END;
$$;

-- migrate:down
DROP FUNCTION semantic.write_initial_book_body(
  integer,integer,uuid,uuid,integer,jsonb,jsonb,integer[],uuid[],integer[],uuid[]
);
