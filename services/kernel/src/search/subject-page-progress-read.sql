-- A locator for the original request only. The native parent must still admit the next seek.
SELECT partition_no,observation,pending_page FROM search.public_filter_observation
WHERE state='open' AND pending_request=:request::text
  AND expires_at>floor(extract(epoch FROM clock_timestamp())*1000)::bigint
ORDER BY expires_at DESC,observation LIMIT 1;
