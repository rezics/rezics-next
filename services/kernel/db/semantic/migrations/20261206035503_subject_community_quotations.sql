-- migrate:up

ALTER TABLE semantic.inbound_link ADD COLUMN source_published_at timestamptz;

CREATE INDEX inbound_quotation_feed_page ON semantic.inbound_link
  (route, subject_id,
   COALESCE(source_published_at, uuid_extract_timestamp(source_subject_id), 'epoch'::timestamptz) DESC,
   source_subject_id DESC)
  WHERE present AND NOT suppressed AND source_type = 'schema:Quotation'
    AND context_id = '00000000-0000-8000-8000-000000000000'
    AND filter_value = '00000000-0000-0000-0000-000000000000'
    AND property IN ('schema:about', 'schema:spokenByCharacter');

-- migrate:down
-- The current Semantic projection owns quotation-feed order.
