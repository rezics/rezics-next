-- migrate:up
-- Each of the four existing lanes carries its last certified tip and the last
-- possible change with at least 1, 2 or 4 terms of either script family.
-- A revision outside this writer cuts every earlier proof at its previous tip.
ALTER TABLE search.public_filter_repair_authority
  ADD COLUMN book_rank_term_frontier bigint[] DEFAULT '{}'::bigint[] NOT NULL,
  ADD CONSTRAINT public_filter_repair_authority_book_rank_term_frontier_check CHECK ((cardinality(book_rank_term_frontier) = ANY (ARRAY[0, 7])));

CREATE OR REPLACE FUNCTION search.record_discovery_book_rank(target text, home integer, previous_filter jsonb, planned_filter jsonb) RETURNS bigint
    LANGUAGE sql
    AS $_$
  INSERT INTO search.public_filter_repair_authority AS a
    (physical_target,lane,revision,book_rank_tip,book_rank_history,book_rank_term_history,book_rank_term_frontier)
  VALUES ($1,$2%4,1,1,ARRAY[ROW(0,1,
    search.book_rank_keyword_bounds($3),search.book_rank_word_bounds($3),
    search.book_rank_keyword_bounds($4),search.book_rank_word_bounds($4))::search.book_rank_transition],
    ARRAY[search.book_rank_term_capacity($3,$4,0)+8192*search.book_rank_term_capacity($3,$4,1)],
    ARRAY[1,1,1,1,1,1,1]::bigint[])
  ON CONFLICT (physical_target,lane) DO UPDATE SET
    revision=a.revision+1,book_rank_tip=a.revision+1,
    book_rank_term_frontier=ARRAY[a.revision+1,
      CASE WHEN excluded.book_rank_term_history[1]%8192>=1 THEN a.revision+1
           WHEN a.book_rank_term_frontier[1]=a.book_rank_tip THEN a.book_rank_term_frontier[2] ELSE a.book_rank_tip END,
      CASE WHEN excluded.book_rank_term_history[1]/8192>=1 THEN a.revision+1
           WHEN a.book_rank_term_frontier[1]=a.book_rank_tip THEN a.book_rank_term_frontier[3] ELSE a.book_rank_tip END,
      CASE WHEN excluded.book_rank_term_history[1]%8192>=2 THEN a.revision+1
           WHEN a.book_rank_term_frontier[1]=a.book_rank_tip THEN a.book_rank_term_frontier[4] ELSE a.book_rank_tip END,
      CASE WHEN excluded.book_rank_term_history[1]/8192>=2 THEN a.revision+1
           WHEN a.book_rank_term_frontier[1]=a.book_rank_tip THEN a.book_rank_term_frontier[5] ELSE a.book_rank_tip END,
      CASE WHEN excluded.book_rank_term_history[1]%8192>=4 THEN a.revision+1
           WHEN a.book_rank_term_frontier[1]=a.book_rank_tip THEN a.book_rank_term_frontier[6] ELSE a.book_rank_tip END,
      CASE WHEN excluded.book_rank_term_history[1]/8192>=4 THEN a.revision+1
           WHEN a.book_rank_term_frontier[1]=a.book_rank_tip THEN a.book_rank_term_frontier[7] ELSE a.book_rank_tip END],
    book_rank_term_history=excluded.book_rank_term_history||a.book_rank_term_history[1:3],
    book_rank_history=ARRAY[ROW(a.book_rank_tip,a.revision+1,
      (excluded.book_rank_history[1]).previous_keywords,(excluded.book_rank_history[1]).previous_words,
      (excluded.book_rank_history[1]).planned_keywords,(excluded.book_rank_history[1]).planned_words
    )::search.book_rank_transition]||a.book_rank_history[1:3]
  RETURNING book_rank_tip
$_$;

-- migrate:down
CREATE OR REPLACE FUNCTION search.record_discovery_book_rank(target text, home integer, previous_filter jsonb, planned_filter jsonb) RETURNS bigint
    LANGUAGE sql
    AS $_$
  INSERT INTO search.public_filter_repair_authority AS a
    (physical_target,lane,revision,book_rank_tip,book_rank_history,book_rank_term_history)
  VALUES ($1,$2%4,1,1,ARRAY[ROW(0,1,
    search.book_rank_keyword_bounds($3),search.book_rank_word_bounds($3),
    search.book_rank_keyword_bounds($4),search.book_rank_word_bounds($4))::search.book_rank_transition],
    ARRAY[search.book_rank_term_capacity($3,$4,0)+8192*search.book_rank_term_capacity($3,$4,1)])
  ON CONFLICT (physical_target,lane) DO UPDATE SET
    revision=a.revision+1,book_rank_tip=a.revision+1,
    book_rank_term_history=excluded.book_rank_term_history||a.book_rank_term_history[1:3],
    book_rank_history=ARRAY[ROW(a.book_rank_tip,a.revision+1,
      (excluded.book_rank_history[1]).previous_keywords,(excluded.book_rank_history[1]).previous_words,
      (excluded.book_rank_history[1]).planned_keywords,(excluded.book_rank_history[1]).planned_words
    )::search.book_rank_transition]||a.book_rank_history[1:3]
  RETURNING book_rank_tip
$_$;

ALTER TABLE search.public_filter_repair_authority DROP COLUMN book_rank_term_frontier;
