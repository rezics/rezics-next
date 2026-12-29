import { readAccountDiscoveryBindings } from '../access/account-discovery-source.ts';
import { readPublicViews } from '../access/public-views.ts';
import { bindRatingDependencies } from '../rating/dependencies.ts';
import type { Pool } from 'pg';
import { emptyBirthRankCertificate } from '../rating/realm-rank-convergence.ts';
import { installBirthCanonicalCoverage } from '../semantic/canonical-birth-coverage.ts';
import { readAccount, readPublicIdentities } from '../access/account-data.ts';
import { deadlineClient, within } from '../access/authenticate.ts';
import { GrantDeniedError } from '../access/grant-commands.ts';
import { resourceAuthorization } from '../access/index.ts';
import { readRealm, readRealmIdentity, readRealmIdentityAt } from '../community/realm.ts';
import { prepareRealmLabels, readRealmLabels } from '../community/realm-labels.ts';
import { problemSchema } from '../http/problem.ts';
import { IDEMPOTENCY_HEADER, SESSION_HEADER, idempotencyKeyOf } from '../http/request.ts';
import {
  LibraryNotFoundError,
  createLibraryCommandRunner,
  libraryCommandReceiptDigestForActor,
  readShelfWriteAvailability,
  requireRoute,
} from '../library/command-support.ts';
import { ShelfReadUnavailableError } from '../library/shelf-reader-unavailable.ts';
import { SubjectIdentityUnavailableError, readableSubjects, resolveSubject } from '../library/subject-anchor.ts';
import {
  AuthenticationError,
  accessCheck,
  accessCommandAuthorization,
  actorOf,
  snapshotReadActor,
} from '../request/access.ts';
import { readCurrentClassificationAssociation } from '../semantic/classification-association.ts';
import { publicContextEligibility, readContext } from '../semantic/context.ts';
import { currentRelationFacts, currentRelationKey } from '../semantic/current-relations.ts';
import { activeRelease, readRelease } from '../semantic/definitions.ts';
import { subjectReadEligibility } from '../semantic/eligibility.ts';
import { identityEpochStore } from '../semantic/identity-adapters/index.ts';
import { admitIdentityRatingEffect } from '../semantic/identity-rating-admission.ts';
import { withReadTransaction } from '../semantic/read.ts';
import { withPublicStatementReader } from '../semantic/statement-disclosure.ts';
import { createSubjectCanonicalNames } from '../semantic/subject-source-key-pages.ts';
import { readSubjectSummaryObservation } from '../semantic/summaries.ts';

/** Only the native HTTP composition owns both sides of this empty projection. */
export function composeBirthCanonicalCoverage(pool: Pool): void {
  installBirthCanonicalCoverage(pool, emptyBirthRankCertificate);
}

/** Install the exact native values; importing Rating itself never selects another domain runtime. */
export function composeRatingDependencies(): void {
  bindRatingDependencies({
    AuthenticationError,
    GrantDeniedError,
    IDEMPOTENCY_HEADER,
    LibraryNotFoundError,
    SESSION_HEADER,
    ShelfReadUnavailableError,
    SubjectIdentityUnavailableError,
    accessCheck,
    accessCommandAuthorization,
    activeRelease,
    actorOf,
    admitIdentityRatingEffect,
    createLibraryCommandRunner,
    createSubjectCanonicalNames,
    currentRelationFacts,
    currentRelationKey,
    deadlineClient,
    idempotencyKeyOf,
    identityEpochStore,
    libraryCommandReceiptDigestForActor,
    problemSchema,
    prepareRealmLabels,
    readRealmLabels,
    publicContextEligibility,
    readAccount,
    readContext,
    readCurrentClassificationAssociation,
    readAccountDiscoveryBindings,
    readPublicViews,
    readPublicIdentities,
    readRealm,
    readRealmIdentity,
    readRealmIdentityAt,
    readRelease,
    readShelfWriteAvailability,
    readSubjectSummaryObservation,
    readableSubjects,
    requireRoute,
    resolveSubject,
    resourceAuthorization,
    snapshotReadActor,
    subjectReadEligibility,
    withPublicStatementReader,
    withReadTransaction,
    within,
  });
}
