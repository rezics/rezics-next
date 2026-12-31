DELETE FROM content.video_decision d USING (
 SELECT revision FROM content.video_decision WHERE package_id=:id::uuid AND operation<>'retire' ORDER BY revision LIMIT 128
) batch WHERE d.package_id=:id AND d.revision=batch.revision;
