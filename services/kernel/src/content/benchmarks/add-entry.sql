INSERT INTO content.benchmark_entry(version_id,id,author_id,task,state,release_id,opponent_id,payload,summary)
VALUES (:version::uuid,:id::uuid,:author::uuid,:task::integer,:state::text,:release::uuid,:opponent::nullable(uuid),:payload::jsonb,:summary::jsonb);
