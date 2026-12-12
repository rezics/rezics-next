-- migrate:up

-- Complete continuations now seek only their original copies. Pending intent and opening checks remain.
DROP INDEX search.discovery_book_rank_settled_delta;
DROP FUNCTION search.book_rank_settled_delta(text, bigint, integer, bigint, search.book_rank_keyword_multirange, numrange, integer);

-- migrate:down

CREATE FUNCTION search.book_rank_settled_delta(prefix text, generation bigint, lane integer, since bigint, keywords search.book_rank_keyword_multirange, words numrange, ceiling integer) RETURNS TABLE(route integer, source_id uuid, "position" bigint, book_rank_filter jsonb)
    LANGUAGE sql STABLE STRICT ROWS 25
    SET enable_seqscan TO 'off'
    SET enable_bitmapscan TO 'off'
    AS $_$
SELECT c.route,c.source_id,c.position,c.book_rank_filter
FROM search.discovery_copy c
WHERE (c.prefix,c.generation,(c.route/16)%4) = ($1,$2,$3)
  AND c.kind='schema:Book' AND c.settled AND NOT c.deleted AND c.book_rank_revision>$4
  AND search.book_rank_keyword_bounds(c.book_rank_filter) && $5
  AND search.book_rank_word_bounds(c.book_rank_filter) && $6
LIMIT greatest(0,least($7,24))+1
$_$;

CREATE INDEX discovery_book_rank_settled_delta ON search.discovery_copy USING gist (prefix, generation, (((route / 16) % 4)), book_rank_revision, search.book_rank_keyword_bounds(book_rank_filter), search.book_rank_word_bounds(book_rank_filter)) WHERE ((kind = 'schema:Book'::text) AND settled AND (NOT deleted) AND (book_rank_revision IS NOT NULL));
