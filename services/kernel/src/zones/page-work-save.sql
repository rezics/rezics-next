WITH input AS (
 SELECT :route::integer AS route, :zone_id::uuid AS zone_id, :expected::bigint AS expected,
   :viewer::text AS viewer, :slot::smallint AS slot, :request::text AS request,
   :basis::text AS basis, :generation::uuid AS generation, :position::jsonb AS position
), active AS MATERIALIZED (
 SELECT input.* FROM input
 WHERE EXISTS (SELECT FROM zones.zone z WHERE z.route=input.route AND z.zone_id=input.zone_id
   AND z.state='active' AND z.configuration IS NOT NULL)
), installed AS (
 INSERT INTO zones.page_preparation (route,zone_id,viewer,slot,request,basis,generation,revision,position)
 SELECT active.route,active.zone_id,active.viewer,active.slot,active.request,active.basis,
   active.generation,1,active.position
 FROM active WHERE expected=0
 ON CONFLICT (route,zone_id,viewer,slot) DO NOTHING
 RETURNING revision
), updated AS (
 UPDATE zones.page_preparation AS p
 SET request=active.request,basis=active.basis,generation=active.generation,
   revision=p.revision+1,position=active.position
 FROM active
 WHERE (p.route,p.zone_id,p.viewer,p.slot)=(active.route,active.zone_id,active.viewer,active.slot)
   AND p.revision=active.expected
 RETURNING p.revision
)
SELECT revision::text AS revision FROM installed
UNION ALL SELECT revision::text AS revision FROM updated;
