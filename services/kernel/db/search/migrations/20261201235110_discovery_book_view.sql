-- migrate:up
CREATE TABLE search.discovery_book_view (
  partition_no integer NOT NULL DEFAULT 0 CHECK (partition_no=0),
  prefix text COLLATE "C" PRIMARY KEY,
  generation bigint NOT NULL,
  index_uuid text COLLATE "C" NOT NULL,
  incarnation uuid NOT NULL,
  release_head integer NOT NULL CHECK (release_head>0),
  release_digest text NOT NULL,
  registration text COLLATE "C" NOT NULL,
  definition uuid NOT NULL,
  bootstrap uuid NOT NULL,
  receiver_receipt text NOT NULL,
  FOREIGN KEY (partition_no,prefix,generation) REFERENCES search.discovery_generation(partition_no,prefix,generation) ON DELETE CASCADE
);

CREATE FUNCTION search.discovery_book_view_bound(prefix text, generation bigint, index_uuid text, incarnation uuid)
RETURNS boolean LANGUAGE sql STABLE STRICT AS $$
  SELECT EXISTS (SELECT FROM search.discovery_book_view b
    WHERE (b.prefix,b.generation,b.index_uuid,b.incarnation)=($1,$2,$3,$4))
$$;

-- migrate:down
DROP FUNCTION search.discovery_book_view_bound(text,bigint,text,uuid);
DROP TABLE search.discovery_book_view;
