SELECT t.thread_id, t.publication_place_id, t.interactive_pilot,
       to_char(t.published_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS published_at
FROM jsonb_to_recordset(:keys::jsonb) k(route integer, id uuid)
JOIN content.thread t ON (t.route,t.thread_id)=(k.route,k.id)
WHERE t.published_at IS NOT NULL;
