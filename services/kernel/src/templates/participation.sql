-- The command locks the template before any personal change, including a first save.
WITH args AS (
  SELECT :route::integer AS home, :id::uuid AS target, :actor::uuid AS actor,
         :save::nullable(boolean) AS save, :apply::boolean AS apply
), previous AS MATERIALIZED (
  SELECT p.saved,p.used FROM templates.participation p JOIN args a
    ON (p.route,p.template_id,p.account_id)=(a.home,a.target,a.actor)
), changed AS (
  INSERT INTO templates.participation AS p(route,template_id,account_id,saved,used)
  SELECT home,target,actor,coalesce(save,false),apply FROM args
  ON CONFLICT (route,template_id,account_id)
  DO UPDATE SET saved=coalesce((SELECT save FROM args),p.saved),used=p.used OR excluded.used
  RETURNING saved,used
)
UPDATE templates.creation_template t SET
  saves=saves + changed.saved::integer - coalesce((SELECT saved FROM previous),false)::integer,
  participants=participants + changed.used::integer - coalesce((SELECT used FROM previous),false)::integer,
  uses=uses + a.apply::integer
FROM changed CROSS JOIN args a WHERE t.route=a.home AND t.id=a.target;
