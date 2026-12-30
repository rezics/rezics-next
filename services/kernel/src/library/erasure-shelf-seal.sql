-- Cancel the current rebuild under the same lock as its next native page. No new personal purge work is enqueued.
WITH sealed AS (
  INSERT INTO library.shelf_maintenance AS old(route,account_id,mode,epoch)
  VALUES(:route::integer,:account_id::uuid,'purging',1)
  ON CONFLICT (route,account_id) DO UPDATE
  SET mode='purging',ready=false,active_generation=NULL,epoch=old.epoch+1
  WHERE old.mode IN ('open','rebuilding')
  RETURNING route,account_id,run_id
)
UPDATE library.shelf_maintenance_run r SET cancelled=true,enqueue_pending=false,cursor='[]'::jsonb
FROM sealed s WHERE (r.route,r.account_id,r.run_id)=(s.route,s.account_id,s.run_id);
