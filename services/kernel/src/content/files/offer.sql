SELECT content.drive_offer(:owner::uuid,:principal::uuid,:op::text,:data::jsonb,:fresh::uuid,:at::text::timestamptz) AS id;
