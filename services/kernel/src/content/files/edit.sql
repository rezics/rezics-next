SELECT content.drive_edit(:owner::uuid,:op::text,:data::jsonb,:fresh::uuid,:at::text::timestamptz) AS id;
