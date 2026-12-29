WITH releases AS (
  DELETE FROM content.video_publication WHERE subject_id=:subject::uuid AND package_id=:id::uuid RETURNING id
), directory AS (
  DELETE FROM content.video_directory WHERE subject_id=:subject AND package_id=:id RETURNING package_id
)
SELECT EXISTS(SELECT 1 FROM releases) OR EXISTS(SELECT 1 FROM directory) AS changed;
