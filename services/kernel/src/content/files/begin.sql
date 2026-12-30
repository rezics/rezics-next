SELECT content.drive_begin(:owner::uuid,:principal::uuid,:data::jsonb,:fresh::uuid,:file::uuid,:at::text::timestamptz) AS id;
