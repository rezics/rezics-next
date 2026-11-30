-- The exact dispatched versions may settle only after the external writer established visibility.
UPDATE search.discovery_copy c SET settled=true
FROM jsonb_to_recordset(:copies::jsonb) AS i(route integer,id uuid,kind text,version bigint)
WHERE (c.route,c.source_id,c.prefix,c.generation,c.kind,c.position)=
      (i.route,i.id,:prefix::text,:generation::bigint,i.kind,i.version)
  AND NOT c.settled;
