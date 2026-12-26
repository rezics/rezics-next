-- migrate:up
-- Find pages with any requested option without retrieving unrelated saved chapters.
CREATE INDEX gamebook_selected_options
ON application_data.record USING gin (jsonb_path_query_array(value, '$.visits[*].selected[*]'))
WHERE app = 'gamebook' AND kind = 'page';

-- migrate:down
DROP INDEX application_data.gamebook_selected_options;
