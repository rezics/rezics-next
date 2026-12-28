import { memoizedValue } from '../memoized.ts';
import { LIBRARY_ADMITTED_DIRECTORY_MAX_INPUTS } from './contract/identity-admitted-directory-bounds.ts';
import page from './identity-admitted-directory-page.sql';
import releasedPage from '../semantic/identity-epoch-pending-directory-page.sql';

export const libraryAdmittedDirectoryStep = 'library-prearm-directory';

function directoryInputsSQL() {
  return memoizedValue(
    directoryInputsSQL,
    () => `SELECT terminal::text,generation::text,basis_version::text,control_partition,owner_epoch,
    prearm_sequence::text,prearm_transaction_id::text,prearm_epoch,prearm_position::text
    FROM semantic.identity_epoch_input WHERE (partition_no,job_id)=($1,$2)
    ORDER BY terminal LIMIT ${LIBRARY_ADMITTED_DIRECTORY_MAX_INPUTS + 1}`,
  );
}

function releasedEOFSQL() {
  return memoizedValue(
    releasedEOFSQL,
    () => `WITH released_eof AS (
    ${releasedPage.sql.replace(/;\s*$/, '')}
    AND i.sequence=i.final_sequence AND page.original IS NULL AND v.source_receipt IS NULL
  )
  SELECT page_id,true AS empty,disposition_transaction_id,disposition_epoch,disposition_position,
         NULL::jsonb AS source_receipt,digest
  FROM released_eof`,
  );
}

export const libraryAdmittedDirectorySQL = Object.freeze({
  checkpoint: `SELECT s.frontier,s.transaction_id::text,s.native_epoch,s.native_position::text,
    (s.transaction_id IS NULL OR (n.transaction_id IS NOT NULL AND n.epoch=p.epoch AND n.position<=p.position)) AS proven
    FROM semantic.identity_epoch_control control
    JOIN core.partition p ON p.partition_no=control.partition_no AND p.write_state='active' AND p.moved_to IS NULL
    JOIN semantic.identity_epoch_job j
      ON (j.partition_no,j.job_id,j.epoch)=(control.partition_no,control.pending_job,control.pending_epoch)
      AND j.state='pending' AND j.prearm_phase='claiming'
    LEFT JOIN LATERAL (
      SELECT transaction_id,native_epoch,native_position,scope_digest,frontier,xmin
      FROM semantic.identity_epoch_step
      WHERE (partition_no,job_id,job_epoch)=(j.partition_no,j.job_id,j.epoch)
        AND step='library-private-follow-counts' AND state='more' AND version=1
        AND frontier->'after'->>0='${libraryAdmittedDirectoryStep}'
      ORDER BY (frontier->'after'->>3)::numeric DESC LIMIT 1
    ) s ON true
    LEFT JOIN semantic.identity_epoch_native_commit n ON (n.partition_no,n.transaction_id,n.epoch,n.position)
      =(j.partition_no,s.transaction_id,s.native_epoch,s.native_position)
      AND n.xmin=s.xmin AND n.purpose='library-private-follow-counts' AND s.scope_digest=j.scope_digest
      AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
    WHERE (control.partition_no,control.pending_job,control.pending_epoch)=($1,$2,$3)
    FOR UPDATE OF control`,
  get inputs() {
    return directoryInputsSQL();
  },
  jobSeal: `SELECT j.recorded_transaction_id::text AS transaction_id,j.scope_digest,
    jsonb_build_object('partition',j.partition_no,'transactionId',c.transaction_id,'epoch',c.epoch,'position',c.position::text) AS seal
    FROM semantic.identity_epoch_job j
    JOIN semantic.identity_epoch_native_commit original
      ON (original.partition_no,original.transaction_id)=(j.partition_no,j.recorded_transaction_id)
      AND original.purpose='admission'
    JOIN semantic.identity_epoch_prearm_decision s
      ON (s.partition_no,s.job_id,s.job_epoch,s.scope_digest,s.stage)=(j.partition_no,j.job_id,j.epoch,j.scope_digest,'sealed')
    JOIN semantic.identity_epoch_native_commit c
      ON (c.partition_no,c.transaction_id)=(s.partition_no,s.transaction_id)
      AND c.transaction_id=j.prearm_transaction_id AND c.xmin=s.xmin AND c.purpose IN ('admission','identity-prearm')
    JOIN core.partition p ON p.partition_no=j.partition_no AND p.write_state='active' AND p.moved_to IS NULL
      AND p.epoch=original.epoch AND p.epoch=c.epoch AND p.position>=c.position AND original.position<=c.position
    WHERE (j.partition_no,j.job_id,j.epoch)=($1,$2,$3) AND j.state='pending' AND j.prearm_phase='claiming'
      AND j.cancellation_transaction_id IS NULL AND c.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
    FOR SHARE OF j,s,c,p`,
  get page() {
    return page.sql;
  },
  get releasedPage() {
    return releasedPage.sql;
  },
  // Pin the terminal sentinel inside the native proof and keep its durable digest.
  get releasedEOF() {
    return releasedEOFSQL();
  },
  copy: `SELECT c.transaction_id::text AS copy_transaction_id
    FROM semantic.identity_epoch_prearm_custody c
    JOIN semantic.identity_epoch_native_commit n
      ON (n.partition_no,n.transaction_id)=(c.partition_no,c.transaction_id)
      AND n.xmin=c.xmin AND n.purpose IN ('admission','identity-prearm')
    JOIN core.partition p ON p.partition_no=c.partition_no AND p.epoch=n.epoch
      AND p.position>=n.position AND p.write_state='active' AND p.moved_to IS NULL
    WHERE (c.partition_no,c.job_id,c.generation,c.sequence)=($1,$2,$3,$4)
      AND (c.directory_partition,c.page_id,c.empty)=($5,$6,$7)
      AND c.directory_receipt=$8::jsonb AND c.source_receipt IS NOT DISTINCT FROM $9::jsonb
      AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
    FOR SHARE OF c,n,p`,
  insert: `INSERT INTO semantic.identity_epoch_step
    (partition_no,transaction_id,native_epoch,native_position,job_id,job_epoch,step,version,scope_digest,frontier,state,work)
    SELECT partition_no,transaction_id,epoch,position,$3,$4,'library-private-follow-counts',1,$5,$6,'more',$7
    FROM semantic.identity_epoch_native_commit
    WHERE (partition_no,transaction_id)=($1,$2) AND purpose='library-private-follow-counts'
    ON CONFLICT DO NOTHING
    RETURNING transaction_id`,
});
