INSERT INTO atlas.release (route,atlas_id,revision,released_at)
VALUES ($1,$2,$3,$4)
ON CONFLICT (route,atlas_id,revision) DO NOTHING;
