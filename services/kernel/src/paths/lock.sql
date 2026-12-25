-- Touch the row so a SERIALIZABLE waiter with an older snapshot retries before choosing a primary.
-- A binding edit leaves the namespace metadata version unchanged.
UPDATE paths.namespace SET version=version WHERE route=:route AND id=:id
RETURNING id,owner_id,title,policy,visibility,grants,version;
