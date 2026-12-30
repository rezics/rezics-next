SELECT introduction_document AS description, introduction_about AS about
FROM library.collection
WHERE route = :route AND collection_id = :id AND revision = :revision
  AND state = 'active' AND membership_kind = 'curated';
