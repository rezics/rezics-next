WITH input AS NOT MATERIALIZED (
  SELECT :parent::uuid AS parent_id,
         :scheme::uuid AS scheme_id,
         :after_route::integer AS after_route,
         :after_subject::uuid AS after_subject,
         :after_slot::uuid AS after_slot,
         :after_candidate::uuid AS after_candidate
),
-- Count foreign-scheme edges against the page limit and advance past their full keys.
broader AS MATERIALIZED (
  SELECT selected.route, selected.subject_id, selected.slot_id, selected.candidate_id
  FROM semantic.search_selected selected CROSS JOIN input
  WHERE selected.active
    AND selected.property='skos:broader' COLLATE "C"
    AND selected.body->'value'->>'type'='value'
    AND (selected.body->'value'->>'content') COLLATE "C"=input.parent_id::text COLLATE "C"
    AND (selected.route,selected.subject_id,selected.slot_id,selected.candidate_id)>
      (input.after_route,input.after_subject,input.after_slot,input.after_candidate)
  ORDER BY selected.route,selected.subject_id,selected.slot_id,selected.candidate_id
  LIMIT :limit::integer
)
SELECT broader.route,
       broader.subject_id::text AS child,
       broader.slot_id::text AS slot,
       broader.candidate_id::text AS candidate,
       CASE
         WHEN subject.subject_id IS NULL THEN 'unavailable'
         WHEN subject.type <> 'skos:Concept' COLLATE "C" OR subject.visibility <> 'visible' THEN 'irrelevant'
         WHEN selection.ready IS NOT TRUE THEN 'preparing'
         WHEN EXISTS (
           SELECT 1 FROM semantic.search_selected membership
           WHERE membership.route=broader.route AND membership.subject_id=broader.subject_id
             AND membership.active AND membership.property='skos:inScheme' COLLATE "C"
             AND membership.body->'value'->>'type'='value'
             AND (membership.body->'value'->>'content') COLLATE "C"=input.scheme_id::text COLLATE "C"
         ) THEN 'candidate'
         ELSE 'irrelevant'
       END AS eligibility
FROM broader CROSS JOIN input
LEFT JOIN semantic.subject subject
  ON subject.route=broader.route AND subject.subject_id=broader.subject_id
LEFT JOIN semantic.search_selection_state selection
  ON selection.route=broader.route AND selection.subject_id=broader.subject_id
ORDER BY broader.route,broader.subject_id,broader.slot_id,broader.candidate_id;
