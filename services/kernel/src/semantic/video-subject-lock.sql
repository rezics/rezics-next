SELECT subject_id FROM semantic.subject
WHERE route=:route::integer AND subject_id=:subject::uuid AND visibility='visible'
FOR SHARE;
