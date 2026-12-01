-- migrate:up
CREATE TABLE search.discovery_replacement (
  prefix text COLLATE "C" PRIMARY KEY,
  attempt uuid NOT NULL DEFAULT gen_random_uuid(),
  generation bigint NOT NULL,
  index_uuid text COLLATE "C" NOT NULL,
  incarnation uuid NOT NULL,
  previous_generation bigint NOT NULL,
  previous_uuid text COLLATE "C" NOT NULL,
  previous_incarnation uuid NOT NULL,
  registration text COLLATE "C",
  consumer text,
  bootstrap uuid,
  definition uuid,
  release_digest text,
  release_head integer,
  enrollment_root text,
  receiver_generation bigint,
  CHECK (generation > previous_generation AND previous_generation > 0),
  CHECK (release_head > 0 AND receiver_generation >= 0),
  CHECK (num_nonnulls(registration,consumer,bootstrap,definition,release_digest,release_head,enrollment_root,receiver_generation) IN (0,8))
);

CREATE INDEX generation_publication_discovery_intent ON search.generation_publication (prefix)
WHERE partition_no=0 AND family='discovery' AND phase='intent';

-- migrate:down
DROP INDEX search.generation_publication_discovery_intent;
DROP TABLE search.discovery_replacement;
