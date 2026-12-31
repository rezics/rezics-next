-- A locator for the original request only. The native parent must still admit the next seek.
SELECT observation,literal_page FROM search.public_filter_observation
WHERE state='open' AND literal_request=:request::text
  AND expires_at>floor(extract(epoch FROM clock_timestamp())*1000)::bigint
ORDER BY expires_at DESC,observation LIMIT 1;
