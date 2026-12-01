-- migrate:up

CREATE TABLE semantic.withdrawn_proposal (
    account_id uuid NOT NULL,
    purge_after timestamptz NOT NULL,
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    candidate_id uuid NOT NULL,
    PRIMARY KEY (route, subject_id, candidate_id),
    FOREIGN KEY (route, subject_id, candidate_id) REFERENCES semantic.record_lifecycle (route, subject_id, candidate_id)
        ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED
);

CREATE INDEX withdrawn_proposal_account_page
    ON semantic.withdrawn_proposal (account_id, purge_after, subject_id, candidate_id);

INSERT INTO semantic.withdrawn_proposal (account_id, purge_after, route, subject_id, candidate_id)
SELECT author.principal_id, lifecycle.purge_after, lifecycle.route, lifecycle.subject_id, lifecycle.candidate_id
FROM semantic.record_lifecycle lifecycle
JOIN semantic.candidate candidate USING (route, subject_id, candidate_id)
JOIN semantic.revision original
    ON (original.route, original.subject_id, original.revision) = (candidate.route, candidate.subject_id, candidate.revision)
JOIN editorial.write_basis author
    ON author.partition_no = lifecycle.route / 16 AND author.transaction_id = original.recorded_transaction_id
    AND author.principal_kind = 'account'
JOIN editorial.write_basis withdrawal
    ON withdrawal.partition_no = lifecycle.route / 16 AND withdrawal.transaction_id = lifecycle.deletion_transaction_id
    AND withdrawal.principal_kind = 'account' AND withdrawal.principal_id = author.principal_id
JOIN access.account account
    ON account.route = get_byte(uuid_send(author.principal_id), 10) * 256 + get_byte(uuid_send(author.principal_id), 11)
    AND account.account_id = author.principal_id AND account.state IN ('active', 'suspended')
WHERE lifecycle.state = 'deleted' AND lifecycle.purge_after > statement_timestamp()
    AND candidate.origin = 'proposal' AND candidate.revision = lifecycle.revision AND NOT candidate.erasure_private;

-- migrate:down

DROP TABLE semantic.withdrawn_proposal;
