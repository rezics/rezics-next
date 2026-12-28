import { memoizedValue } from '../memoized.ts';
import { foreignIdentityGenerationHoldSQL } from './canonical-source-bounds.ts';
import pendingSource from '../semantic/identity-scoped-pending-library-plan.sql';
import labelOriginals from './identity-native-label-originals.sql';
import ownerPublicationCopiedTicket from './identity-owner-publication-copied-ticket.sql';
import { libraryIdentityLabelReferenceEncoding } from './identity-native-planner-types.ts';

/** Start from the one working generation and its one plan. Superseded scope history is never scanned. */
export function ownerPublicationCandidateSQL(route: string, collection: string, account: string): string {
  return `WITH working AS MATERIALIZED (
        SELECT g.route,g.collection_id,g.generation,g.version FROM library.canonical_source_generation g
        WHERE (g.route,g.collection_id,g.logical_owner_id)=(${route},${collection},${account})
          AND g.state='working' AND g.source_exhausted AND g.driver='done'
          AND g.basis->>'labelReferenceEncoding'='${libraryIdentityLabelReferenceEncoding}'
      )
      SELECT p.job_id::text,p.job_epoch::text,p.plan_key,s.owner_readback,p.source_identity,p.scope,p.capture_id::text
      FROM working g
      JOIN library.identity_scope_plan p USING(route,collection_id,generation)
      JOIN library.identity_epoch_participant_scope s
        ON (s.partition_no,s.job_id,s.job_epoch,s.source_route,s.source_id,s.plan_key)=
           ((p.route >> 4),p.job_id,p.job_epoch,p.route,p.collection_id,p.plan_key)
      JOIN semantic.identity_epoch_job j
        ON (j.partition_no,j.job_id,j.epoch)=(s.partition_no,s.job_id,s.job_epoch)
      JOIN semantic.identity_epoch_control control
        ON (control.partition_no,control.pending_job,control.pending_epoch)=(s.partition_no,s.job_id,s.job_epoch)
      WHERE p.state='sealed' AND p.version=g.version AND j.state='pending' AND p.account_id=${account}
        AND p.scope='collection-source' AND p.source_identity->>'scope'='private_builtin'
        AND s.owner_id=p.account_id AND s.exhausted AND s.owner_readback->>'generation'=g.generation::text
        AND s.owner_readback->>'state'='folded' AND s.owner_readback->'verification'->>'state'='matched'
        AND (s.owner_readback->'publication'->>'state' IS DISTINCT FROM 'readback'
          OR s.owner_readback->'publication'->'basis'->'copiedTicket' IS NULL)`;
}

/** Exact native SQL identities. Each cost counts index/foreign-key/control probes inclusively.
 * Range descriptors add one EOF slot to the admitted LIMIT; point descriptors never scale with result rows.
 * Zero witnessKeys: these are structural native operations, never permission or membership witnesses.
 */
const ownerOriginalSeek = `SELECT canonical,original FROM (
    (SELECT canonical_subject_id AS canonical,stored_subject_id AS original
      FROM library.canonical_source_reference
      WHERE (route,collection_id,generation)=($1,$2,$3)
        AND (canonical_subject_id,stored_subject_id)>
          (COALESCE($4::uuid,'00000000-0000-0000-0000-000000000000'),
           COALESCE($5::uuid,'00000000-0000-0000-0000-000000000000'))
      ORDER BY canonical_subject_id,stored_subject_id,driver,fact_id LIMIT 1)
    UNION ALL
    (SELECT canonical_subject_id AS canonical,stored_subject_id AS original
      FROM library.identity_scope_label_absence
      WHERE (route,collection_id,generation)=($1,$2,$3)
        AND (canonical_subject_id,stored_subject_id)>
          (COALESCE($4::uuid,'00000000-0000-0000-0000-000000000000'),
           COALESCE($5::uuid,'00000000-0000-0000-0000-000000000000'))
      ORDER BY canonical_subject_id,stored_subject_id,label_id LIMIT 1)
    ) candidates ORDER BY canonical,original LIMIT 1`;

function retainedGenerationsSQL() {
  return memoizedValue(
    retainedGenerationsSQL,
    () => `SELECT g.generation::text,g.state,
      CASE WHEN g.state='working' AND g.basis ? 'identityPlan' THEN ${foreignIdentityGenerationHoldSQL}
           ELSE false END AS foreign_held
    FROM library.canonical_source_generation g WHERE (g.route,g.collection_id)=($1,$2)
    ORDER BY g.generation LIMIT 2 FOR UPDATE OF g` as const,
  );
}

export const libraryIdentitySQL = Object.freeze({
  // The Library work catalog matches the statement issued by holdLocalPendingLibrarySource.
  get pendingSource() {
    return pendingSource.sql;
  },
  get labelOriginals() {
    return labelOriginals['~standard'].query.text;
  },
  labelReferenceEncoding: `SELECT COALESCE(basis->>'labelReferenceEncoding'='${libraryIdentityLabelReferenceEncoding}',false) AS enabled
    FROM library.canonical_source_generation WHERE (route,collection_id,generation)=($1,$2,$3)`,
  oldFacts:
    'SELECT stored_subject_id::text AS "storedSubjectId",fact_id::text AS "factId"\n        FROM library.canonical_source_fact WHERE route=$1 AND collection_id=$2 AND generation=$3 AND basis_digest=$7\n        AND driver=$4 AND (stored_subject_id,fact_id)>($5::uuid,$6::uuid)\n        ORDER BY stored_subject_id,fact_id LIMIT $8',
  oldReferences:
    'SELECT stored_subject_id::text AS "storedSubjectId",fact_id::text AS "factId"\n        FROM library.canonical_source_reference WHERE route=$1 AND collection_id=$2 AND generation=$3\n        AND driver=$4 AND (stored_subject_id,fact_id)>($5::uuid,$6::uuid)\n        ORDER BY stored_subject_id,fact_id LIMIT $7',
  invalidateKey:
    "UPDATE library.identity_scope_plan SET state='invalidated'\n        WHERE route=$1 AND collection_id=$2 AND plan_key=$3",
  invalidateKeyInline:
    "UPDATE library.identity_scope_plan SET state='invalidated' WHERE route=$1 AND collection_id=$2 AND plan_key=$3",
  get retainedGenerations() {
    return retainedGenerationsSQL();
  },
  oldHead: 'SELECT generation::text FROM library.canonical_source_head WHERE route=$1 AND collection_id=$2 FOR UPDATE',
  oldState:
    "SELECT jsonb_build_object('readyGeneration',ready_generation,'readyBasis',ready_basis,\n        'workingGeneration',working_generation,'workingBasis',working_basis) AS basis\n       FROM library.canonical_source_state WHERE route=$1 AND collection_id=$2\n         AND (ready_generation IS NOT NULL OR working_generation IS NOT NULL) FOR UPDATE",
  invalidateGeneration:
    "UPDATE library.identity_scope_plan SET state='invalidated'\n      WHERE route=$1 AND collection_id=$2 AND generation=$3 AND state IN ('building','sealed')",
  abandonWorking:
    "UPDATE library.canonical_source_generation SET state='abandoned' WHERE route=$1 AND collection_id=$2 AND state='working'",
  insertGeneration:
    'INSERT INTO library.canonical_source_generation(route,collection_id,generation,basis,driver,logical_owner_id)\n      VALUES($1,$2,$3,$4::jsonb,$5,$6)',
  insertPlan:
    'INSERT INTO library.identity_scope_plan\n      (route,collection_id,plan_key,account_id,source_identity,job_id,job_epoch,scope,generation,capture_id,capture_frontier,\n       collection_fence,account_fence,job_transaction_id,scope_digest,driver,old_head,old_state,frontier,phase,job_writer_fence)\n      VALUES($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9,$10,$11::jsonb,$12,$13,$14,$15,$16,$17,$18::jsonb,$19::jsonb,$20,$21::jsonb)',
  advanceCapture:
    "UPDATE library.identity_scope_plan SET capture_frontier=$4::jsonb\n        WHERE route=$1 AND collection_id=$2 AND plan_key=$3 AND state='building'",
  mappingClaim:
    'SELECT m.terminal::text,g.published_epoch::text AS epoch,g.pending_job::text,g.pending_epoch::text\n           FROM semantic.identity_epoch_mapping m JOIN semantic.identity_epoch_group g\n            ON (g.partition_no,g.terminal)=(m.control_partition,m.control_group)\n           WHERE m.route=$1 AND m.original=$2 AND g.partition_no=$3 FOR SHARE OF m,g',
  insertEffect:
    'INSERT INTO library.identity_scope_effect\n          (route,collection_id,plan_key,effect_key,disposition,original,operation)\n          VALUES($1,$2,$3,$4,$5,$6,$7::jsonb) ON CONFLICT DO NOTHING',
  readEffect:
    'SELECT operation FROM library.identity_scope_effect\n            WHERE route=$1 AND collection_id=$2 AND plan_key=$3 AND effect_key=$4 AND disposition=$5',
  insertReference:
    'INSERT INTO library.canonical_source_reference\n        (route,collection_id,generation,canonical_subject_id,stored_subject_id,driver,fact_id)\n        VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING',
  insertLabelAbsence: `INSERT INTO library.identity_scope_label_absence
    (route,collection_id,generation,canonical_subject_id,stored_subject_id,label_id)
    VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,
  advanceGeneration:
    "UPDATE library.canonical_source_generation SET driver=$4,after_subject=$5,after_fact=$6,\n      source_exhausted=$7,version=version+1 WHERE route=$1 AND collection_id=$2 AND generation=$3 AND state='working' AND version=$8 RETURNING generation",
  advancePlan:
    'UPDATE library.identity_scope_plan SET driver=$4,after_subject=$5,after_fact=$6,version=version+1,frontier=$7::jsonb,phase=$8\n      WHERE route=$1 AND collection_id=$2 AND plan_key=$3',
  foreignReadback: `SELECT p.foreign_readback FROM library.identity_scope_plan p
    JOIN library.canonical_source_generation g USING(route,collection_id,generation)
    WHERE (p.route,p.collection_id,p.plan_key)=($1,$2,$3) AND p.state='building'
      AND p.phase='raw' AND p.driver='done' AND p.version=g.version
      AND g.state='working' AND g.source_exhausted AND g.driver='done'
      AND g.basis->>'identityPlan'=p.plan_key FOR SHARE OF g`,
  saveForeignReadback: `UPDATE library.identity_scope_plan
    SET foreign_readback=$5::jsonb,
        frontier=CASE WHEN $5::jsonb->'ownerWinner'->>'state'='matched' THEN $5::jsonb->'frontier'
                      ELSE frontier END
    WHERE (route,collection_id,plan_key,version)=($1,$2,$3,$4)
      AND state='building' AND phase='raw' AND driver='done'
      AND foreign_readback IS NOT DISTINCT FROM $6::jsonb RETURNING plan_key`,
  readForeignReference: `SELECT 1 FROM library.canonical_source_reference
    WHERE (route,collection_id,generation,canonical_subject_id,stored_subject_id,driver,fact_id)
      =($1,$2,$3,$4,$5,$6,$7) FOR SHARE`,
  readForeignAbsence: `SELECT 1 FROM library.identity_scope_label_absence
    WHERE (route,collection_id,generation,canonical_subject_id,stored_subject_id,label_id)
      =($1,$2,$3,$4,$5,$6) FOR SHARE`,
  detachHead:
    'DELETE FROM library.canonical_source_head h\n        WHERE h.route=$1 AND h.collection_id=$2 AND h.generation=$3\n        AND EXISTS(SELECT 1 FROM library.identity_scope_effect e\n          WHERE e.route=$1 AND e.collection_id=$2 AND e.plan_key=$4 LIMIT 1)',
  detachState:
    'UPDATE library.canonical_source_state SET ready_generation=NULL,ready_basis=NULL,\n        working_generation=NULL,working_basis=NULL,after_subject_id=NULL,after_driver=NULL,after_fact_id=NULL,\n        pending_mapping=true,source_exhausted=false WHERE route=$1 AND collection_id=$2\n        AND EXISTS(SELECT 1 FROM library.identity_scope_effect e\n          WHERE e.route=$1 AND e.collection_id=$2 AND e.plan_key=$3 LIMIT 1)',
  insertSeal:
    'INSERT INTO library.identity_scope_seal\n          (route,collection_id,plan_key,generation,version,frontier,capture_frontier,transaction_id)\n          VALUES($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8)',
  sealPlan:
    "UPDATE library.identity_scope_plan SET state='sealed',seal_transaction_id=$4\n          WHERE route=$1 AND collection_id=$2 AND plan_key=$3 AND version=$5 AND driver='done' AND state='building'",
  nextPlan:
    "SELECT source_identity,scope FROM library.identity_scope_plan\n        WHERE route=$1 AND job_id=$2 AND job_epoch=$3 AND state='building'\n        ORDER BY collection_id,plan_key LIMIT 1",
  effectPage:
    'SELECT effect_key,disposition,original::text FROM library.identity_scope_effect\n         WHERE route=$1 AND collection_id=$2 AND plan_key=$3\n         AND (effect_key,disposition)>($4::text COLLATE "C",$5::text COLLATE "C")\n         ORDER BY effect_key,disposition LIMIT $6',
  receiveScope: `INSERT INTO library.identity_epoch_participant_scope
        (partition_no,job_id,job_epoch,source_route,source_id,owner_id,plan_key,owner_readback)
        VALUES($1,$2,$3,$4,$5,$6,$7,CASE WHEN $8::boolean THEN '{"state":"scanning"}'::jsonb END)
        ON CONFLICT DO NOTHING`,
  receiveScopeCursor: `SELECT after_effect_key,after_disposition,exhausted
        FROM library.identity_epoch_participant_scope
        WHERE partition_no=$1 AND job_id=$2 AND job_epoch=$3 AND source_route=$4 AND source_id=$5
          AND owner_id=$6 AND plan_key=$7`,
  advanceReceiveScope: `UPDATE library.identity_epoch_participant_scope
        SET after_effect_key=$8,after_disposition=$9,exhausted=$10
        WHERE partition_no=$1 AND job_id=$2 AND job_epoch=$3 AND source_route=$4 AND source_id=$5 AND owner_id=$6 AND plan_key=$7
          AND after_effect_key=$11 AND after_disposition=$12 AND NOT exhausted
        RETURNING plan_key`,
  nextReceiveScope: `WITH pending AS MATERIALIZED (
        SELECT source_route,source_id,owner_id,plan_key,after_effect_key,after_disposition
        FROM library.identity_epoch_participant_scope
        WHERE partition_no=$1 AND job_id=$2 AND job_epoch=$3 AND NOT exhausted
        ORDER BY source_route,source_id,plan_key LIMIT 1
      )
      SELECT p.source_identity,p.scope,s.after_effect_key,s.after_disposition
      FROM pending s JOIN library.identity_scope_plan p
        ON (p.route,p.collection_id,p.plan_key)=(s.source_route,s.source_id,s.plan_key)
       AND p.job_id=$2 AND p.job_epoch=$3 AND p.account_id=s.owner_id AND p.state='sealed'`,
  nextOwnerReadback: `WITH pending AS MATERIALIZED (
        SELECT source_route,source_id,owner_id,plan_key,owner_readback
        FROM library.identity_epoch_participant_scope
        WHERE partition_no=$1 AND job_id=$2 AND job_epoch=$3 AND exhausted
          AND owner_readback->>'state' IN ('scanning','folded')
          AND owner_readback->'verification'->>'state' IS DISTINCT FROM 'matched'
        ORDER BY owner_readback->>'state' DESC,source_route,source_id,plan_key LIMIT 1 FOR UPDATE
      )
      SELECT s.plan_key,s.owner_readback,p.source_identity,p.scope
      FROM pending s JOIN library.identity_scope_plan p
        ON (p.route,p.collection_id,p.plan_key)=(s.source_route,s.source_id,s.plan_key)
       AND p.job_id=$2 AND p.job_epoch=$3 AND p.account_id=s.owner_id`,
  canonicalScopes: `SELECT eligible.source_route,eligible.source_id,held.owner_held
      FROM (SELECT EXISTS (
        SELECT 1 FROM library.identity_epoch_participant_scope h
        WHERE h.partition_no=$1 AND h.job_id=$2 AND h.job_epoch=$3 AND h.exhausted
          AND h.owner_readback->>'state' IN ('scanning','folded')
      ) AS owner_held) held
      LEFT JOIN LATERAL (
        SELECT DISTINCT s.source_route,s.source_id
        FROM library.identity_epoch_participant_scope s
        WHERE s.partition_no=$1 AND s.job_id=$2 AND s.job_epoch=$3
          AND (NOT held.owner_held OR NOT EXISTS (
            SELECT 1 FROM library.identity_epoch_participant_scope h
            WHERE (h.partition_no,h.job_id,h.job_epoch,h.source_route,h.source_id)=
                  (s.partition_no,s.job_id,s.job_epoch,s.source_route,s.source_id)
              AND h.exhausted AND h.owner_readback->>'state' IN ('scanning','folded')
          ))
        ORDER BY s.source_route,s.source_id LIMIT 100
      ) eligible ON true
      ORDER BY eligible.source_route,eligible.source_id`,
  advanceOwnerReadback: `UPDATE library.identity_epoch_participant_scope SET owner_readback=$7::jsonb
        WHERE partition_no=$1 AND job_id=$2 AND job_epoch=$3 AND source_route=$4 AND source_id=$5 AND plan_key=$6
          AND exhausted AND owner_readback=$8::jsonb RETURNING plan_key`,
  nextOwnerPublication: ownerPublicationCandidateSQL('$1', '$2', '$3'),
  get ownerPublicationCopiedTicket() {
    return ownerPublicationCopiedTicket.sql;
  },
  ownerPublicationLocator: `SELECT s.registration::text,s.revision::text,a.attempt,
        r.directory_transaction::text,r.page_id,r.ordinal
      FROM semantic.identity_scope_summary s
      JOIN semantic.identity_scope_attempt a USING(partition_no,source_key,scope_id,registration)
      JOIN LATERAL (
        SELECT t.directory_transaction,t.page_id,t.ordinal,t.disposition FROM semantic.identity_scope_prearm_receipt t
        WHERE (t.partition_no,t.source_key,t.scope_id,t.registration,t.job_id,t.job_epoch)=
              (a.partition_no,a.source_key,a.scope_id,a.registration,a.job_id,a.job_epoch)
        ORDER BY t.directory_transaction,t.page_id,t.ordinal,t.disposition LIMIT 1
      ) r ON r.disposition='unsafe'
      WHERE (s.partition_no,s.source_key,s.scope_id)=($1,$2,$3)
        AND s.capture_id=$4 AND s.source=$5::jsonb AND s.state='ready' AND s.active=0 AND s.scan_complete
        AND (a.job_id,a.job_epoch)=($6,$7) AND a.state='finished'
        AND octet_length(a.attempt::text)<=1024 AND octet_length(r.page_id) BETWEEN 1 AND 256`,
  ownerPublicationReceipt: `SELECT 1 FROM library.identity_epoch_participant_scope s
      JOIN semantic.identity_epoch_native_commit n ON n.partition_no=s.partition_no
        AND n.transaction_id=$8 AND n.xmin=s.xmin AND n.purpose='library-private-follow-counts'
      JOIN core.partition p ON p.partition_no=n.partition_no AND p.epoch=n.epoch AND p.position>=n.position
        AND p.write_state='active' AND p.moved_to IS NULL
      WHERE (s.partition_no,s.job_id,s.job_epoch,s.source_route,s.source_id,s.plan_key)=($1,$2,$3,$4,$5,$6)
        AND s.exhausted AND s.owner_readback=$7::jsonb AND s.owner_readback->'publication'->>'state'='staged'
        AND s.owner_readback->'publication'->>'transactionId'=n.transaction_id::text
        AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
      FOR SHARE OF n,p`,
  ownerVerificationPage: `SELECT canonical::text,original::text FROM (${ownerOriginalSeek}) next_original`,
  ownerStatePage: `WITH next_original AS MATERIALIZED (${ownerOriginalSeek})
      SELECT r.canonical::text,r.original::text,(e.subject_id IS NOT NULL) AS live,e.owner_write_seq::text AS sequence,
             (e.library_profile_pin IS NOT NULL) AS pinned,c.owner_write_seq::text AS clear_sequence
      FROM next_original r
      LEFT JOIN library.entry e ON (e.route,e.account_id,e.subject_id)=($1,$6,r.original)
      LEFT JOIN library.entry_clear c ON (c.route,c.account_id,c.subject_id)=($1,$6,r.original)`,
} as const);
