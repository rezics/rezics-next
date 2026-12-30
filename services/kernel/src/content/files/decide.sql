SELECT content.drive_decision(:owner::uuid,:principal::uuid,:op::text,:data::jsonb,:at::text::timestamptz) AS id;
