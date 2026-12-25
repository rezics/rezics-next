UPDATE paths.namespace SET title=:title,visibility=:visibility,grants=:grants::jsonb,version=version+1
WHERE route=:route AND id=:id AND version=:version;
