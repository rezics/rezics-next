UPDATE content.video_work_policy SET revision=revision+1,suspended=:suspended::boolean
WHERE subject_id=:subject::uuid AND revision=:revision::integer RETURNING revision;
