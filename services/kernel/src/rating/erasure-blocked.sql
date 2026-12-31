WITH owner AS (SELECT :route::integer AS route,:voter_id::uuid AS voter_id)
SELECT EXISTS(SELECT FROM access.erasure WHERE route=i.route AND account_id=i.voter_id) AS erased,
       EXISTS(SELECT FROM rating.voter_state s JOIN rating.erasure_page p USING(route,voter_id)
         WHERE s.route=i.route AND s.voter_id=i.voter_id AND p.terminal AND p.page_id=s.transition_id) AS recorded
FROM owner i LIMIT 1;
