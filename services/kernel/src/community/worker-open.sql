-- The first dependency page is due at registration, with no skipped-tick backfill.
INSERT INTO community.worker_page (task, partition_no, locator, due_at)
VALUES ('dependencies', 0, '', statement_timestamp()),
       ('expiry', 0, '', date_bin(interval '1 minute', statement_timestamp(), timestamptz '2000-01-01 00:00:00+00') + interval '1 minute'),
       ('members', 0, '', date_bin(interval '10 minutes', statement_timestamp(), timestamptz '2000-01-01 00:00:00+00') + interval '10 minutes')
ON CONFLICT DO NOTHING;
