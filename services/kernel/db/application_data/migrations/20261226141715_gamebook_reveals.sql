-- migrate:up
-- The head and its pages share a catalogue/release prefix. Keeping the
-- numeric boundary in the index also bounds a return to an early fork.
CREATE FUNCTION application_data.gamebook_edition(record_id text)
RETURNS text LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT split_part(record_id, '/', 1) || '/' || split_part(record_id, '/', 2)
$$;

CREATE INDEX gamebook_edition_records ON application_data.record
  (route, account_id, application_data.gamebook_edition(record_id),
   (CASE WHEN app = 'gamebook' AND kind = 'page' THEN split_part(record_id, '/', 3)::integer END))
WHERE deletion_id IS NULL AND app = 'gamebook';

CREATE INDEX gamebook_recent_heads ON application_data.record (route, account_id, change_no DESC)
WHERE deletion_id IS NULL AND app = 'gamebook' AND kind = 'head';

CREATE INDEX gamebook_catalogue_heads ON application_data.record
  (route, account_id, split_part(record_id, '/', 1), change_no DESC)
WHERE deletion_id IS NULL AND app = 'gamebook' AND kind = 'head';

-- Index both meanings of a choice. A popular ending in someone else's save
-- or another placement of the same text must not supply candidate pages.
CREATE FUNCTION application_data.gamebook_choices(owner_id uuid, page_id text, body jsonb)
RETURNS text[] LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT ARRAY(
    SELECT owner_id::text || '/' || application_data.gamebook_edition(page_id) || '/' || hint.key
    FROM jsonb_path_query(body, '$.visits[*]') AS v(item)
    CROSS JOIN LATERAL jsonb_array_elements_text(jsonb_path_query_array(v.item, '$.selected[*]')) AS answer(option_id)
    CROSS JOIN LATERAL (VALUES (option_id), ('picked:' || (v.item->>'chosenAt') || '/' || option_id)) AS hint(key)
    WHERE hint.key IS NOT NULL
  )
$$;

CREATE INDEX gamebook_selected_options ON application_data.record
USING gin (application_data.gamebook_choices(account_id, record_id, value))
WITH (fastupdate = off)
WHERE deletion_id IS NULL AND app = 'gamebook' AND kind = 'page';

-- migrate:down
DROP INDEX application_data.gamebook_selected_options;
DROP FUNCTION application_data.gamebook_choices(uuid, text, jsonb);
DROP INDEX application_data.gamebook_catalogue_heads;
DROP INDEX application_data.gamebook_recent_heads;
DROP INDEX application_data.gamebook_edition_records;
DROP FUNCTION application_data.gamebook_edition(text);
