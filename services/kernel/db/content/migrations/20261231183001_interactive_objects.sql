-- migrate:up
-- A package lives beside its future Post. The uploaded source and the exact
-- browser output are separately immutable. Only the latter can be launched.
CREATE TABLE content.interactive_package (
  route integer NOT NULL,
  package_version_id uuid NOT NULL,
  thread_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  target jsonb NOT NULL CHECK(jsonb_typeof(target)='object' AND octet_length(target::text)<=2048),
  post_id uuid,
  state text NOT NULL DEFAULT 'uploading' CHECK(state IN ('uploading','sealed','cancelled')),
  source_bytes integer NOT NULL CHECK(source_bytes BETWEEN 1 AND 16908288),
  source_sha256 text NOT NULL CHECK(source_sha256 ~ '^[0-9a-f]{64}$'),
  output_bytes integer NOT NULL CHECK(output_bytes BETWEEN 1 AND 16777216),
  output_sha256 text NOT NULL CHECK(output_sha256 ~ '^[0-9a-f]{64}$'),
  next_index integer NOT NULL DEFAULT 0 CHECK(next_index BETWEEN 0 AND ((source_bytes+1048575)/1048576)),
  output_key text,
  script_hashes text[],
  style_hashes text[],
  manifest jsonb,
  created_at timestamptz NOT NULL,
  expires_at timestamptz,
  PRIMARY KEY(route,package_version_id),
  CHECK (route=get_byte(uuid_send(package_version_id),10)*256+get_byte(uuid_send(package_version_id),11)),
  CHECK (route=get_byte(uuid_send(thread_id),10)*256+get_byte(uuid_send(thread_id),11)),
  CHECK (post_id IS NULL OR (state='sealed' AND expires_at IS NULL AND
    route=get_byte(uuid_send(post_id),10)*256+get_byte(uuid_send(post_id),11))),
  CHECK (state='sealed' OR expires_at IS NOT NULL),
  CHECK ((state='sealed')=(output_key IS NOT NULL)),
  CHECK ((state='sealed')=(script_hashes IS NOT NULL)),
  CHECK ((state='sealed')=(style_hashes IS NOT NULL)),
  CHECK ((state='sealed')=(manifest IS NOT NULL)),
  CHECK (state<>'sealed' OR (next_index=(source_bytes+1048575)/1048576 AND
    octet_length(output_key)<=64 AND cardinality(script_hashes)+cardinality(style_hashes)<=48
    AND jsonb_typeof(manifest)='object' AND octet_length(manifest::text)<=131072))
);
CREATE INDEX interactive_package_owner ON content.interactive_package(owner_id,package_version_id);
CREATE INDEX interactive_package_uploads ON content.interactive_package(owner_id,package_version_id)
  WHERE post_id IS NULL AND state<>'cancelled';
CREATE INDEX interactive_package_global_due ON content.interactive_package(expires_at,package_version_id)
  WHERE expires_at IS NOT NULL;
CREATE INDEX interactive_package_due ON content.interactive_package((route >> 4),expires_at,package_version_id)
  WHERE expires_at IS NOT NULL;

-- A durable, expiring intent precedes each provider call. Retired keys remain
-- independently reachable after deleting the parent package or losing a reply.
CREATE TABLE content.interactive_object (
  route integer NOT NULL,
  object_id uuid NOT NULL,
  package_version_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  part_index integer NOT NULL CHECK(part_index BETWEEN -1 AND 16),
  byte_count integer NOT NULL CHECK(byte_count BETWEEN 1 AND CASE WHEN part_index=-1 THEN 16777216 ELSE 1048576 END),
  sha256 text NOT NULL CHECK(sha256 ~ '^[0-9a-f]{64}$'),
  state text NOT NULL DEFAULT 'staged' CHECK(state IN ('staged','held','retired')),
  due timestamptz,
  PRIMARY KEY(route,object_id),
  CHECK ((state='held')=(due IS NULL)),
  CHECK (route=get_byte(uuid_send(object_id),10)*256+get_byte(uuid_send(object_id),11)),
  CHECK (route=get_byte(uuid_send(package_version_id),10)*256+get_byte(uuid_send(package_version_id),11))
);
CREATE UNIQUE INDEX interactive_object_claim ON content.interactive_object(route,package_version_id,part_index)
  WHERE state='held';
CREATE INDEX interactive_object_owner ON content.interactive_object(owner_id,object_id);
CREATE INDEX interactive_object_global_due ON content.interactive_object(due,object_id) WHERE due IS NOT NULL;
CREATE INDEX interactive_object_due ON content.interactive_object((route >> 4),due,object_id)
  WHERE due IS NOT NULL;

-- The ordinary Post category remains measured. The closed pilot independently
-- caps admitted bytes, retained versions, open uploads and unconfirmed writes.
CREATE TABLE content.interactive_balance (
  owner_id uuid PRIMARY KEY,
  byte_count bigint NOT NULL DEFAULT 0 CHECK(byte_count>=0),
  provider_bytes bigint NOT NULL DEFAULT 0 CHECK(provider_bytes>=0),
  versions integer NOT NULL DEFAULT 0 CHECK(versions>=0),
  uploads integer NOT NULL DEFAULT 0 CHECK(uploads>=0),
  pending integer NOT NULL DEFAULT 0 CHECK(pending>=0)
);
CREATE FUNCTION content.adjust_interactive_balance(who uuid, bytes integer, versions_delta integer,
    uploads_delta integer,pending_delta integer,provider_delta integer)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE b content.interactive_balance;
BEGIN
  IF (bytes,versions_delta,uploads_delta,pending_delta,provider_delta)=(0,0,0,0,0) THEN RETURN; END IF;
  INSERT INTO content.interactive_balance(owner_id) VALUES(who)
    ON CONFLICT(owner_id) DO UPDATE SET owner_id=EXCLUDED.owner_id;
  UPDATE content.interactive_balance SET byte_count=byte_count+bytes,versions=versions+versions_delta,
    uploads=uploads+uploads_delta,pending=pending+pending_delta,provider_bytes=provider_bytes+provider_delta
    WHERE owner_id=who RETURNING * INTO STRICT b;
  IF greatest(b.byte_count,b.provider_bytes)>2147483648 OR b.versions>1024 OR b.uploads>32 OR b.pending>64 THEN
    RAISE EXCEPTION 'Interactive Post capacity exceeded' USING ERRCODE='RZ413';
  ELSIF (b.byte_count,b.versions,b.uploads,b.pending,b.provider_bytes)=(0,0,0,0,0) THEN
    DELETE FROM content.interactive_balance WHERE owner_id=who;
  END IF;
END $$;
CREATE FUNCTION content.interactive_intent_usage() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    PERFORM content.adjust_interactive_balance(NEW.owner_id,0,0,0,1,NEW.byte_count);
  ELSIF TG_OP='DELETE' THEN
    PERFORM content.adjust_interactive_balance(OLD.owner_id,0,0,0,-(OLD.state='staged')::integer,-OLD.byte_count);
  ELSIF OLD.state='staged' AND NEW.state<>'staged' THEN
    PERFORM content.adjust_interactive_balance(OLD.owner_id,0,0,0,-1,0);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER interactive_intent_usage AFTER INSERT OR DELETE OR UPDATE OF state ON content.interactive_object
  FOR EACH ROW EXECUTE FUNCTION content.interactive_intent_usage();

CREATE FUNCTION content.interactive_package_usage() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p content.interactive_package; added integer:=0; uploading integer:=0;
  n integer; complete boolean; stored integer;
BEGIN
  IF TG_OP<>'INSERT' AND OLD.state<>'cancelled' THEN
    added:=-1;
    uploading:=-(OLD.state='uploading')::integer;
  END IF;
  IF TG_OP<>'DELETE' AND NEW.state<>'cancelled' THEN
    p:=NEW;
    added:=added+1;
    uploading:=uploading+(NEW.state='uploading')::integer;
  ELSE
    p:=OLD;
  END IF;
  n:=p.source_bytes+p.output_bytes;
  -- Count cancelled receipts until their TTL too. A succession of cancelled
  -- uploads cannot build an unbounded backlog of metadata or provider bytes.
  PERFORM content.adjust_interactive_balance(p.owner_id,n*added,
    (TG_OP='INSERT')::integer-(TG_OP='DELETE')::integer,uploading,0,0);
  IF TG_OP='DELETE' OR NEW.state='cancelled' THEN
    -- Only committed parts are immediately collectible. Unconfirmed PUTs
    -- keep their original expiry beyond the provider's write deadline.
    UPDATE content.interactive_object SET state='retired',due=statement_timestamp()
      WHERE route=p.route AND package_version_id=p.package_version_id AND state='held';
    PERFORM content.set_file_usage(p.route,'interactive',p.package_version_id,
      NULL,NULL,'post',p.package_version_id,NULL,0,0,0,0);
    RETURN OLD;
  END IF;
  complete:=p.state='sealed';
  stored:=CASE WHEN complete THEN n ELSE least(p.source_bytes,p.next_index*1048576) END;
  PERFORM content.set_file_usage(p.route,'interactive',p.package_version_id,
    'account',p.owner_id,'post',COALESCE(p.post_id,p.package_version_id),NULL,
    CASE WHEN complete THEN n ELSE 0 END,stored,CASE WHEN complete THEN 0 ELSE n END,
    complete::integer,(NOT complete)::integer);
  RETURN NEW;
END $$;
CREATE TRIGGER interactive_package_usage
  AFTER INSERT OR DELETE OR UPDATE OF state,next_index,post_id ON content.interactive_package
  FOR EACH ROW EXECUTE FUNCTION content.interactive_package_usage();

-- migrate:down
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM content.interactive_package) OR EXISTS(SELECT 1 FROM content.interactive_object) THEN
    RAISE EXCEPTION 'Retire interactive packages and confirm provider cleanup before rollback';
  END IF;
END $$;
DROP TABLE content.interactive_package;
DROP FUNCTION content.interactive_package_usage();
DROP TABLE content.interactive_object;
DROP FUNCTION content.interactive_intent_usage();
DROP FUNCTION content.adjust_interactive_balance(uuid,integer,integer,integer,integer,integer);
DROP TABLE content.interactive_balance;
