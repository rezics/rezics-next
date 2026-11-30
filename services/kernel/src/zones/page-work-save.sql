WITH input AS (
 SELECT :route::integer AS route, :zone_id::uuid AS zone_id, :expected::bigint AS expected,
  :position::jsonb AS position
), admitted AS (
 SELECT * FROM input
 WHERE octet_length(position::text)<=1048576
  AND EXISTS (SELECT 1 FROM zones.zone z WHERE z.route=input.route AND z.zone_id=input.zone_id
   AND z.state='active' AND z.configuration IS NOT NULL)
), updated AS (
 UPDATE zones.page_preparation p
 SET request=:request::text, basis=:basis::text, generation=:generation::uuid,
  revision=p.revision+1, position=admitted.position
 FROM admitted
 WHERE p.route=admitted.route AND p.zone_id=admitted.zone_id AND p.viewer=:viewer::text AND p.slot=:slot::smallint
  AND p.generation=:expected_generation::uuid AND p.revision=admitted.expected
 RETURNING p.revision
), inserted AS (
 INSERT INTO zones.page_preparation (route,zone_id,viewer,slot,request,basis,generation,revision,position)
 SELECT route,zone_id,:viewer::text,:slot::smallint,:request::text,:basis::text,:generation::uuid,1,position
 FROM admitted
 WHERE expected=0
 ON CONFLICT (route,zone_id,viewer,slot) DO NOTHING
 RETURNING revision
)
SELECT revision::text AS revision FROM updated
UNION ALL
SELECT revision::text AS revision FROM inserted;
