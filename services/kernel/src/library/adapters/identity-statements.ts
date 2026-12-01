/** Identity SQL catalog. Core owns arithmetic; composition binds this catalog to the application. */

import { memoizedValue } from '../../memoized.ts';
import { LIBRARY_ADMITTED_DIRECTORY_METADATA } from '../contract/identity-admitted-directory-bounds.ts';
import type { IdentityNativeCatalog, IdentitySqlWork } from '../contract/index.ts';
import { libraryIdentitySQL } from '../identity-native-planner-statements.ts';
import { libraryAdmittedDirectorySQL } from '../identity-admitted-directory-statements.ts';
import { pendingLibraryMappingSQL } from '../../semantic/identity-pending-library-mapping-statements.ts';
import { pendingLibrarySourceSQL } from '../../semantic/identity-pending-library-source-statements.ts';
import { BOUNDED_OWNER_ENTRY_WINNER_SQL, BOUNDED_OWNER_ORIGINAL_TRUTH_SQL } from '../owner-index.ts';
import plan from '../identity-native-planner-read.sql';
import job from '../identity-native-planner-job.sql';
import time from '../../command/time.sql';
import fence from '../../command/fence.sql';
import noEffectFence from '../../command/no-effect-fence.sql';
import partition from '../../partition/read.sql';
import account from '../../access/account-share.sql';
import commit from '../../semantic/identity-epoch-store-insert-native-commit.sql';
import savedJob from '../../semantic/identity-epoch-store-select-job-4.sql';
import libraryTransform from '../../semantic/identity-epoch-store-library-transform.sql';
import { identityEpochLibraryInputsSQL } from '../../semantic/identity-epoch-library-inputs.ts';
import inputs from '../../semantic/identity-epoch-store-select-input.sql';
import originals from '../../semantic/identity-epoch-store-select-original.sql';
import owners from '../../semantic/identity-epoch-read-owners.sql';
import sources from '../../semantic/identity-epoch-read-sources.sql';
import pending from '../../semantic/identity-epoch-read-pending.sql';
import mapping from '../../semantic/identity-epoch-read-current.sql';
import facts from '../collection-source-native-facts.sql';
import labels from '../owner-index-native-label-originals.sql';
import accountQuery from '../native-source-custody-account.sql';
import sourceQuery from '../native-source-custody-source.sql';
import outputQuery from '../native-source-custody-output.sql';
import fencesQuery from '../native-source-custody-fences.sql';
import identityCapture from '../identity-native-planner-source.sql';
import proofQuery from '../native-source-custody-proof.sql';
import {
  LIBRARY_IDENTITY_PLAN_RESULT_BYTES,
  LIBRARY_IDENTITY_SELECTED_STATEMENTS,
  libraryIdentityBoundedPlanSQL,
  libraryIdentitySelectedBindBound,
} from '../identity-native-planner-projection.ts';

export const nativeIdentityPartitionQuery = Object.freeze({
  sql: `SELECT epoch, position::text AS position, write_state AS "writeState",
    CASE WHEN moved_to IS NULL THEN NULL ELSE '' END AS "movedTo"
    FROM core.partition WHERE partition_no=$1 FOR SHARE`,
  params: Object.freeze(['partition_no']),
});

export const libraryIdentityJobSizeSQL =
  'SELECT octet_length(intent::text) AS bytes FROM semantic.identity_epoch_job WHERE partition_no=$1 AND job_id=$2 AND epoch=$3';

function identitySqlWork(): Readonly<Record<string, IdentitySqlWork>> {
  const part = (
    name: keyof typeof libraryIdentitySQL,
    nativeRows: number,
    nativePoints: number,
    identityMetadataRows: number,
    resultBytes: number,
    emptySeeks = 1,
    extra: { candidateKeys?: number; rangeLimitParameter?: number } = {},
  ): IdentitySqlWork =>
    Object.freeze({
      sql: libraryIdentitySQL[name],
      nativeRows,
      nativePoints,
      identityMetadataRows,
      emptySeeks,
      resultBytes,
      ...extra,
    });
  const metadata = LIBRARY_ADMITTED_DIRECTORY_METADATA;
  const released = {
    nativeRows: 17,
    nativePoints: 15,
    identityMetadataRows: metadata.releasedPage,
    emptySeeks: 15,
    resultBytes: 640,
  };
  return Object.freeze({
    libraryAdmittedDirectoryCheckpoint: {
      sql: libraryAdmittedDirectorySQL.checkpoint,
      nativeRows: 5,
      nativePoints: 5,
      identityMetadataRows: metadata.checkpoint,
      emptySeeks: 5,
      resultBytes: 2304,
    },
    libraryAdmittedDirectoryInputs: {
      sql: libraryAdmittedDirectorySQL.inputs,
      nativeRows: 3,
      nativePoints: 1,
      identityMetadataRows: metadata.inputs,
      emptySeeks: 1,
      resultBytes: 1536,
    },
    libraryAdmittedDirectoryPage: {
      sql: libraryAdmittedDirectorySQL.page,
      nativeRows: 8,
      nativePoints: 8,
      identityMetadataRows: 8,
      emptySeeks: 8,
      resultBytes: 256,
      candidateKeys: 1,
    },
    libraryAdmittedDirectoryJobSeal: {
      sql: libraryAdmittedDirectorySQL.jobSeal,
      nativeRows: 5,
      nativePoints: 5,
      identityMetadataRows: metadata.jobSeal,
      emptySeeks: 5,
      resultBytes: 384,
    },
    libraryAdmittedDirectoryReleasedPage: {
      sql: libraryAdmittedDirectorySQL.releasedPage,
      ...released,
      candidateKeys: 1,
    },
    libraryAdmittedDirectoryReleasedEOF: {
      sql: libraryAdmittedDirectorySQL.releasedEOF,
      ...released,
    },
    libraryAdmittedDirectoryCopy: {
      sql: libraryAdmittedDirectorySQL.copy,
      nativeRows: 3,
      nativePoints: 3,
      identityMetadataRows: metadata.copy,
      emptySeeks: 3,
      resultBytes: 128,
    },
    libraryAdmittedDirectoryInsert: {
      sql: libraryAdmittedDirectorySQL.insert,
      nativeRows: 3,
      nativePoints: 3,
      identityMetadataRows: metadata.insert,
      emptySeeks: 1,
      resultBytes: 64,
    },
    ...Object.fromEntries(
      (
        [
          ['source', 7, 7, 640],
          ['hold', 7, 7, 640],
          ['copy', 11, 9, 3072],
          ['ticket', 4, 4, 32],
          ['retain', 8, 8, 32],
        ] as const
      ).map(([name, nativeRows, nativePoints, resultBytes]) => [
        `pendingLibrarySource:${name}`,
        {
          sql: pendingLibrarySourceSQL[name],
          nativeRows,
          nativePoints,
          identityMetadataRows: nativeRows,
          emptySeeks: nativePoints,
          resultBytes,
        },
      ]),
    ),
    pendingLibraryMappingMembership: {
      sql: pendingLibraryMappingSQL.membership,
      nativeRows: 6,
      nativePoints: 6,
      identityMetadataRows: 6,
      emptySeeks: 6,
      resultBytes: 32,
    },
    pendingLibraryMappingAffected: {
      sql: pendingLibraryMappingSQL.affected,
      nativeRows: 7,
      nativePoints: 6,
      identityMetadataRows: 7,
      emptySeeks: 6,
      resultBytes: 512,
    },
    pendingLibraryMappingUnaffected: {
      sql: pendingLibraryMappingSQL.unaffected,
      nativeRows: 6,
      nativePoints: 6,
      identityMetadataRows: 6,
      emptySeeks: 6,
      resultBytes: 2048,
    },
    pendingLibraryMappingUnaffectedControl: {
      sql: pendingLibraryMappingSQL.unaffectedControl,
      nativeRows: 5,
      nativePoints: 5,
      identityMetadataRows: 5,
      emptySeeks: 5,
      resultBytes: 2048,
    },
    pendingSource: part('pendingSource', 15, 15, 13, 32, 14),
    labelOriginals: part('labelOriginals', 0, 1, 0, 256, 1, { rangeLimitParameter: 5 }),
    labelReferenceEncoding: part('labelReferenceEncoding', 1, 1, 0, 64),
    oldFacts: part('oldFacts', 0, 1, 0, 256, 1, { rangeLimitParameter: 8 }),
    oldReferences: part('oldReferences', 0, 1, 0, 256, 1, { rangeLimitParameter: 7 }),
    invalidateKey: part('invalidateKey', 1, 1, 0, 64),
    invalidateKeyInline: part('invalidateKeyInline', 1, 1, 0, 64),
    retainedGenerations: part('retainedGenerations', 10, 8, 7, 256, 8),
    oldHead: part('oldHead', 1, 1, 0, 128),
    oldState: part('oldState', 1, 1, 0, 1024),
    invalidateGeneration: part('invalidateGeneration', 1, 1, 0, 64),
    abandonWorking: part('abandonWorking', 1, 1, 0, 64),
    insertGeneration: part('insertGeneration', 2, 2, 0, 64),
    insertPlan: part('insertPlan', 4, 4, 0, 64),
    advanceCapture: part('advanceCapture', 1, 1, 0, 64),
    mappingClaim: part('mappingClaim', 2, 2, 2, 256),
    insertEffect: part('insertEffect', 2, 2, 0, 64),
    readEffect: part('readEffect', 1, 1, 0, 4608),
    insertReference: part('insertReference', 2, 2, 0, 64),
    insertLabelAbsence: part('insertLabelAbsence', 2, 2, 0, 64),
    advanceGeneration: part('advanceGeneration', 1, 1, 0, 64),
    advancePlan: part('advancePlan', 1, 1, 0, 64),
    foreignReadback: part('foreignReadback', 2, 2, 0, 2112, 2),
    saveForeignReadback: part('saveForeignReadback', 1, 1, 0, 128),
    readForeignReference: part('readForeignReference', 1, 1, 0, 32),
    readForeignAbsence: part('readForeignAbsence', 1, 1, 0, 32),
    detachHead: part('detachHead', 2, 2, 0, 64),
    detachState: part('detachState', 2, 2, 0, 64),
    insertSeal: part('insertSeal', 2, 2, 0, 64),
    sealPlan: part('sealPlan', 1, 1, 0, 64),
    nextPlan: part('nextPlan', 2, 1, 0, 2304),
    effectPage: part('effectPage', 0, 1, 0, 512, 1, { rangeLimitParameter: 6 }),
    receiveScope: part('receiveScope', 2, 3, 0, 64),
    receiveScopeCursor: part('receiveScopeCursor', 1, 1, 0, 2304),
    advanceReceiveScope: part('advanceReceiveScope', 2, 3, 0, 128),
    nextReceiveScope: part('nextReceiveScope', 2, 2, 0, 4608, 2),
    nextOwnerReadback: part('nextOwnerReadback', 2, 2, 0, 6144, 2),
    advanceOwnerReadback: part('advanceOwnerReadback', 2, 2, 0, 128),
    nextOwnerPublication: part('nextOwnerPublication', 5, 5, 2, 6144, 5),
    ownerPublicationCopiedTicket: part('ownerPublicationCopiedTicket', 14, 14, 14, 256, 14),
    ownerPublicationLocator: part('ownerPublicationLocator', 3, 3, 0, 1536, 3),
    ownerPublicationReceipt: part('ownerPublicationReceipt', 3, 3, 0, 32, 3),
    ownerStatePage: part('ownerStatePage', 5, 4, 0, 256, 4, { candidateKeys: 1 }),
    ownerVerificationPage: part('ownerVerificationPage', 2, 2, 0, 128, 2, { candidateKeys: 1 }),
    ownerEntryWinnerTruth: Object.freeze({
      sql: BOUNDED_OWNER_ENTRY_WINNER_SQL,
      nativeRows: 2,
      nativePoints: 2,
      identityMetadataRows: 0,
      emptySeeks: 2,
      resultBytes: 8448,
    }),
    // At most 32 reserved labels and 32 exact parents, one indexed legacy-label probe,
    // and the direct Entry, personal fact, observation, session, copy and clear probes.
    ownerOriginalTruth: Object.freeze({
      sql: BOUNDED_OWNER_ORIGINAL_TRUTH_SQL,
      nativeRows: 144,
      nativePoints: 72,
      identityMetadataRows: 0,
      emptySeeks: 72,
      resultBytes: 8448,
    }),
  });
}

const boundId = 'f'.repeat(36);
const boundDecimal = '9'.repeat(20);
const boundText = String.fromCharCode(1);

const currentCaptureProjectionBytes = Buffer.byteLength(
  JSON.stringify({
    captureId: boundId,
    collectionFence: boundDecimal,
    accountFence: boundDecimal,
    complete: false,
    driver: 'entry_deleted',
    after: boundText.repeat(512),
    tie: boundText.repeat(64),
    sessionId: boundId,
    scanned: boundDecimal,
    version: 2147483647,
  }),
);

export function createIdentityNativeCatalog(): IdentityNativeCatalog {
  return memoizedValue(createIdentityNativeCatalog, () => {
    const selected = LIBRARY_IDENTITY_SELECTED_STATEMENTS();
    return Object.freeze({
      libraryIdentitySQL,
      sqlWork: identitySqlWork(),
      selected: Object.freeze({
        plan: Object.freeze({
          sql: selected.plan.sql,
          values: selected.plan.values,
          rows: 1,
          points: 1,
          metadata: 0,
          output: LIBRARY_IDENTITY_PLAN_RESULT_BYTES,
          seeks: 1,
        }),
        current: Object.freeze({
          sql: selected.current.sql,
          values: selected.current.values,
          rows: 36,
          points: 12,
          metadata: 1,
          output: 64,
          seeks: 6,
        }),
        job: Object.freeze({
          sql: selected.job.sql,
          values: selected.job.values,
          rows: 16,
          points: 13,
          metadata: 16,
          output: 2048,
          seeks: 4,
        }),
        seal: Object.freeze({
          sql: selected.seal.sql,
          values: selected.seal.values,
          rows: 5,
          points: 5,
          metadata: 2,
          output: 256,
          seeks: 1,
        }),
        page: Object.freeze({
          sql: selected.page.sql,
          values: selected.page.values,
          rows: 1,
          points: 0,
          metadata: 0,
          output: 512,
          seeks: 0,
          candidates: 1,
        }),
      }),
      basisQueries: Object.freeze([
        nativeIdentityPartitionQuery,
        accountQuery,
        sourceQuery,
        outputQuery,
        fencesQuery,
        identityCapture,
        proofQuery,
      ]),
      basisWork: Object.freeze([
        {
          sql: nativeIdentityPartitionQuery.sql,
          nativeRows: 16,
          nativePoints: 1,
          identityMetadataRows: 1,
          emptySeeks: 1,
          resultBytes: Buffer.byteLength(
            JSON.stringify({ epoch: 2147483647, position: boundDecimal, writeState: 'active', movedTo: null }),
          ),
        },
        {
          sql: accountQuery.sql,
          nativeRows: 16,
          nativePoints: 1,
          identityMetadataRows: 0,
          emptySeeks: 1,
          resultBytes: Buffer.byteLength(JSON.stringify({ state: 'suspended', fenced: false, epoch: boundDecimal })),
        },
        {
          sql: sourceQuery.sql,
          nativeRows: 48,
          nativePoints: 6,
          identityMetadataRows: 0,
          emptySeeks: 6,
          resultBytes: Buffer.byteLength(
            JSON.stringify({
              accountId: boundId,
              incarnation: boundText.repeat(128),
              generation: boundDecimal,
              state: 'deleted',
              kind: 'dynamic',
              builtin: 'everything',
              visibility: 'unlisted',
              ruleReady: false,
            }),
          ),
        },
        {
          sql: outputQuery.sql,
          nativeRows: 56,
          nativePoints: 7,
          identityMetadataRows: 1,
          emptySeeks: 7,
          resultBytes: Buffer.byteLength(
            JSON.stringify({
              generation: boundId,
              transactionId: boundId,
              position: boundDecimal,
              nativeXid: boundDecimal,
              members: boundDecimal,
              memberFence: boundDecimal,
              sourceGeneration: boundDecimal,
            }),
          ),
        },
        {
          sql: fencesQuery.sql,
          nativeRows: 32,
          nativePoints: 2,
          identityMetadataRows: 0,
          emptySeeks: 2,
          resultBytes: Buffer.byteLength(
            JSON.stringify([
              { kind: 'collection', generation: boundDecimal },
              { kind: 'account', generation: boundDecimal },
            ]),
          ),
        },
        {
          sql: identityCapture.sql,
          nativeRows: 32,
          nativePoints: 1,
          identityMetadataRows: 0,
          emptySeeks: 1,
          resultBytes: currentCaptureProjectionBytes,
        },
        {
          sql: proofQuery.sql,
          nativeRows: 64,
          nativePoints: 3,
          identityMetadataRows: 1,
          emptySeeks: 3,
          resultBytes: Buffer.byteLength(JSON.stringify({ transactionId: boundId, position: boundDecimal })),
        },
      ]),
      plan,
      job,
      time: { sql: time.sql, wireSql: time['~standard'].query.text },
      fence: { sql: fence.sql, wireSql: fence['~standard'].query.text },
      noEffectFence: { sql: noEffectFence.sql, wireSql: noEffectFence['~standard'].query.text },
      partition,
      account: { sql: account['~standard'].query.text },
      commit,
      savedJob,
      libraryTransform,
      identityEpochLibraryInputsSQL,
      inputs,
      originals,
      owners,
      sources,
      pending,
      mapping,
      facts: { sql: facts['~standard'].query.text },
      labels: { sql: labels['~standard'].query.text },
      libraryIdentityJobSizeSQL,
      libraryIdentityBoundedPlanSQL: libraryIdentityBoundedPlanSQL(),
      planResultBytes: LIBRARY_IDENTITY_PLAN_RESULT_BYTES,
      selectedBindCeiling: libraryIdentitySelectedBindBound,
    });
  });
}
