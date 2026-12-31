SELECT
  EXISTS (SELECT 1 FROM content.interactive_submission
          WHERE route=:route::integer AND package_version_id=:id::uuid AND state='suspended') AS suspended,
  EXISTS (SELECT 1 FROM content.interactive_submission
          WHERE route=:route::integer AND package_version_id=:id::uuid AND state IN ('pending','approved')) AS held;
