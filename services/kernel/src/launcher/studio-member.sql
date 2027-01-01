-- unbound: one Global work and account key. Removal and grant are mutually exclusive.
WITH input AS (
    SELECT :account_id::uuid AS account_id, :subject_id::uuid AS subject_id, :publisher::text AS publisher, :role::text AS role
), removed AS (
    DELETE FROM launcher.studio_member m USING input i
    WHERE i.role = 'remove' AND m.account_id = i.account_id AND m.subject_id = i.subject_id AND m.publisher = i.publisher
    RETURNING m.account_id
), granted AS (
    INSERT INTO launcher.studio_member (account_id, subject_id, publisher, role)
    SELECT account_id, subject_id, publisher, role FROM input WHERE role <> 'remove'
    ON CONFLICT (account_id, subject_id) DO UPDATE SET role = EXCLUDED.role
    WHERE studio_member.publisher = EXCLUDED.publisher
    RETURNING account_id
)
SELECT EXISTS (SELECT 1 FROM removed) OR EXISTS (SELECT 1 FROM granted) AS changed;
