import { t } from 'elysia';
import { memoizedValue } from '../memoized.ts';
import { sessionSchema } from './contract/continue-schema.ts';
import { COPY_PURCHASE_ANSWERS } from './contract/index.ts';
import { COPY_ARCHIVE_LIMITS } from './copy-archive-format.ts';
import { profilePinSchema } from './entry-personal-schema.ts';
import { episodeProgressSchema } from './episode-progress-schema.ts';
import { finalManifest } from './library-export-schema.ts';
import { count, nullable, nullableText, object, progressMode, strings, text, uuid } from './portability-schemas.ts';

export function copyArchiveSchemas() {
  return memoizedValue(copyArchiveSchemas, buildCopyArchiveSchemas);
}

function buildCopyArchiveSchemas() {
  const reference = object({ id: uuid, href: text });
  const holdingPin = nullable(profilePinSchema());
  const holding = object({
    section: t.Literal('holdings'),
    copy_id: uuid,
    subject_id: uuid,
    subject_id_reference: reference,
    kind: nullableText,
    status: text,
    purchase: nullable(t.Enum(COPY_PURCHASE_ANSWERS.filter((answer) => answer !== null))),
    library_profile_pin: holdingPin,
    kind_profile_pin: holdingPin,
    status_profile_pin: holdingPin,
    platform_id: t.Optional(nullable(uuid)),
    external_item_id: t.Optional(nullableText),
    platform_account: t.Optional(nullableText),
    location: nullableText,
    source: nullableText,
    acquired_on: nullableText,
    disposed_on: nullableText,
    note: nullableText,
    revision: count,
    created_at: text,
    updated_at: text,
  });
  // A historical session may retain a pin that today's profile decoder does not recognize.
  const archivedPin = nullable(t.Record(text, t.Unknown()));
  const measure = object({ unit: text, amount: nullableText, total: nullableText });
  const session = object({
    section: t.Literal('sessions'),
    session_id: uuid,
    subject_id: uuid,
    subject_id_reference: reference,
    version_subject_id: nullable(uuid),
    version_subject_id_reference: t.Optional(reference),
    mode: text,
    unit: text,
    total: nullableText,
    amount: nullableText,
    additional_measures: t.Optional(t.Array(measure)),
    locator: nullableText,
    position: nullableText,
    completed_unit_count: count,
    episode_completed_count: t.Optional(count),
    state: text,
    revision: count,
    library_profile_pin: archivedPin,
    started_at: text,
    completed_at: nullableText,
    last_changed_at: text,
  });
  const unit = object({
    section: t.Literal('units'),
    unit_kind: t.Optional(strings('local', 'episode')),
    session_id: uuid,
    unit_id: text,
    added_at: text,
  });
  const cursor = { uploadId: uuid, state: strings('cancelled', 'inspecting'), next: nullable(count) };
  const archivePage = {
    ...cursor,
    expiresAt: text,
    manifest: finalManifest(),
    coverage: t.Array(
      object({ section: text, records: count, recordBytes: count, support: strings('evidence-only', 'unsupported') }),
    ),
  };
  const page = { maxItems: COPY_ARCHIVE_LIMITS.page };
  const copyArchivePage = object({
    ...archivePage,
    fullRestoration: t.Literal(false),
    effectsSupported: t.Literal(false),
    holdings: count,
    rows: t.Array(
      object({ ordinal: count, evidence: holding, resolution: t.Literal('unresolved'), reason: text }),
      page,
    ),
  });
  const archiveProgressPage = object({
    ...archivePage,
    occurrences: t.Array(object({ ordinal: count, evidence: session }), page),
  });
  const archiveProgressUnitPage = object({
    ...cursor,
    sourceSessionId: uuid,
    units: t.Array(object({ ordinal: count, evidence: unit }), page),
  });

  const currentMeaning = object({
    id: text,
    labels: t.Record(text, text),
    countForms: t.Optional(t.Record(text, t.Record(text, text))),
    dimension: t.Optional(text),
    minimum: t.Optional(text),
    maximum: t.Optional(text),
    precision: t.Optional(count),
    totalPolicy: t.Optional(strings('optional', 'required', 'forbidden')),
    identity: object({ kind: strings('none', 'session_local') }),
    structure: object({ kind: t.Literal('none') }),
  });
  const archiveProgressReview = object({
    uploadId: uuid,
    reviewId: uuid,
    sourceSessionId: uuid,
    sourceSubjectId: uuid,
    subjectId: uuid,
    historical: object({
      mode: text,
      unit: text,
      total: nullableText,
      amount: nullableText,
      additionalMeasures: t.Array(measure),
      completedUnitCount: count,
      episodeCompletedCount: t.Optional(count),
      state: text,
      sourceRevision: count,
      versionSubjectId: nullable(uuid),
      profilePin: archivedPin,
      sourceTimes: object({ startedAt: text, completedAt: nullableText, lastChangedAt: text }),
    }),
    current: object({
      versionSubjectId: t.Optional(nullable(uuid)),
      profile: object({
        kind: strings('supported', 'unsupported'),
        subjectId: uuid,
        acceptingType: text,
        profileId: t.Optional(text),
        releaseDigest: t.Optional(text),
      }),
      mode: progressMode,
      unit: text,
    }),
    measures: t.Array(
      object({
        sourceUnit: text,
        sourceAmount: nullableText,
        sourceTotal: nullableText,
        currentUnit: nullableText,
        currentMeaning: nullable(currentMeaning),
        amount: strings('absent', 'supported', 'unsupported'),
        total: strings('supported', 'unsupported'),
      }),
    ),
    completedUnits: t.Array(object({ unitId: text, admission: strings('member', 'detached', 'unavailable') })),
    unsupportedHistoricalDates: t.Array(text),
    unsupported: t.Array(text),
    applicable: t.Boolean(),
    recovery: strings('complete', 'partial', 'unsupported'),
    expiresAt: text,
  });
  const application = {
    state: strings('applying', 'recoverable', 'partial', 'applied', 'stale', 'failed'),
    sessionId: nullable(uuid),
    acceptedSteps: count,
    error: nullableText,
  };
  const archiveProgressApplication = object({ uploadId: uuid, reviewId: uuid, totalSteps: count, ...application });
  const archiveProgressResult = object({
    uploadId: uuid,
    review: archiveProgressReview,
    application: nullable(object(application)),
    progressSession: nullable(
      object({
        ...sessionSchema().properties,
        accountId: uuid,
        transactionId: text,
        measures: t.Optional(t.Array(measure)),
      }),
    ),
    completedEpisodes: nullable(episodeProgressSchema),
    expiresAt: text,
  });

  return {
    copyArchivePage,
    archiveProgressPage,
    archiveProgressUnitPage,
    archiveProgressReview,
    archiveProgressApplication,
    archiveProgressResult,
  };
}
