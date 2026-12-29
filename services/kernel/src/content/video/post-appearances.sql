-- unbound: seek up to 13 private keys across certified co-located homes before native Post disclosure.
SELECT thread_id, post_id, revision_id, node_key, ordinal
FROM content.post_video
WHERE subject_id = :subject_id::uuid AND NOT concealed AND NOT suspended
  AND (revision_id, -ordinal) < (:before_revision::uuid, -(:before_ordinal::integer))
ORDER BY revision_id DESC, (-ordinal) DESC
LIMIT :take::integer;
