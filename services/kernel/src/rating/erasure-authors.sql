-- A shared Realm definition and its caption timeline retain other readers'
-- work. Only the two actor references can be cleared under the target seal.
WITH definitions AS MATERIALIZED (
  SELECT id FROM rating.question
  WHERE NOT personal AND owner_id=:voter_id::uuid AND erasure_home=:home::integer
  ORDER BY id LIMIT 100 FOR UPDATE
), creators AS (
  UPDATE rating.question q SET owner_id=NULL,owner_erased=true
  FROM definitions d WHERE q.id=d.id AND q.owner_id=:voter_id::uuid AND NOT q.personal
  RETURNING 1
), labels AS MATERIALIZED (
  SELECT question_id,revision FROM rating.question_label_revision
  WHERE author_id=:voter_id::uuid AND erasure_home=:home::integer
  ORDER BY question_id,revision LIMIT 100 FOR UPDATE
), authors AS (
  UPDATE rating.question_label_revision r SET author_id=NULL,author_erased=true
  FROM labels l WHERE (r.question_id,r.revision)=(l.question_id,l.revision) AND r.author_id=:voter_id::uuid
  RETURNING 1
)
SELECT EXISTS(SELECT FROM creators) OR EXISTS(SELECT FROM authors) AS changed LIMIT 1;
