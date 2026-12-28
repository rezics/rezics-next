import { parseCalibrePosition } from './calibre-position.ts';
import { acceptsProfileDecimal, exactProgressDecimalIssue, type ProgressDecimalRules } from './decimal.ts';
import type { ProgressScalarMeasure } from './values.ts';

export const READ_POSITION_LIMIT_BYTES = 64 * 1024;

export type ReaderPosition = Readonly<{
  source: 'Readium' | 'Audiobookshelf' | 'calibre';
  reference: string;
  updatedAt: string | null;
  percent: string;
  second?: string;
}>;

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function percent(value: unknown): string | null {
  if (typeof value !== 'number' || !(value >= 0 && value <= 1)) return null;
  return String(Math.round(value * 10_000) / 100);
}

/** Read a single local snapshot. Never resolve a resource URL or retain it, excerpts or credentials. */
export function parseReaderPosition(text: string): ReaderPosition | null {
  if (text.length > READ_POSITION_LIMIT_BYTES) return null;
  if (text.trimStart().startsWith('[')) return parseCalibrePosition(text);
  if (new TextEncoder().encode(text).length > READ_POSITION_LIMIT_BYTES) return null;
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!object(data)) return null;
  if ('locations' in data) {
    const { href, type, locations } = data;
    if (
      'libraryItemId' in data ||
      typeof href !== 'string' ||
      !href ||
      /[#\s]/u.test(href) ||
      typeof type !== 'string' ||
      !/^[\w.+-]{1,127}\/[\w.+-]{1,127}$/.test(type) ||
      !object(locations)
    )
      return null;
    // Resource-local progression and position cannot stand in for whole-publication progress.
    const amount = percent(locations.totalProgression);
    return amount === null ? null : { source: 'Readium', reference: type, updatedAt: null, percent: amount };
  }

  const { libraryItemId, episodeId, duration, currentTime, progress, lastUpdate } = data;
  const amount = percent(progress);
  if (
    typeof libraryItemId !== 'string' ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(libraryItemId) ||
    episodeId != null ||
    typeof duration !== 'number' ||
    !Number.isFinite(duration) ||
    duration <= 0 ||
    typeof currentTime !== 'number' ||
    !(currentTime >= 0 && currentTime <= duration) ||
    typeof lastUpdate !== 'number' ||
    !Number.isSafeInteger(lastUpdate) ||
    lastUpdate < 0 ||
    lastUpdate > 8.64e15 ||
    amount === null
  )
    return null;
  const second = String(Math.floor(currentTime));
  if (!acceptsProfileDecimal({ precision: 0 }, second)) return null;
  return {
    source: 'Audiobookshelf',
    reference: libraryItemId,
    updatedAt: new Date(lastUpdate).toISOString(),
    percent: amount,
    second,
  };
}

type Subject = { id: string; type: string; types?: readonly string[] };
type ReaderSubjects = {
  subjectId: string;
  versionSubjectId: string | null;
  subject?: Subject | null;
  versionSubject?: Subject | null;
};

function hasType(subject: Subject, type: string) {
  return subject.type === type || subject.types?.includes(type);
}

/** Never fall back from an undisclosed or mismatched version to its work or a different edition. */
export function readerEditionId(session: ReaderSubjects): string | null {
  const { subjectId, subject, versionSubjectId, versionSubject } = session;
  if (!subjectId || subject?.id !== subjectId) return null;
  if (versionSubjectId === null) return hasType(subject, 'bf:Instance') ? subjectId : null;
  if (!versionSubjectId || versionSubject?.id !== versionSubjectId || !hasType(versionSubject, 'bf:Instance'))
    return null;
  return subjectId === versionSubjectId || hasType(subject, 'schema:Book') ? versionSubjectId : null;
}

// The native FULL response nests presentation. Web projects the same admitted fields onto each measure.
type Meaning = { meaning?: string; dimension?: string };
type ReaderMeasure = ProgressScalarMeasure &
  Meaning & {
    recordingState?: string;
    inputRules?: ProgressDecimalRules | undefined;
    presentation?: Meaning & { recording: { state: string; inputRules?: ProgressDecimalRules } };
  };

export type ReaderPositionSession = ReaderSubjects &
  ReaderMeasure & {
    id: string;
    state: string;
    mode: string;
    revision: number;
    measures?: readonly ReaderMeasure[];
  };

export type ReaderPositionTarget = Readonly<{
  sessionId: string;
  editionId: string;
  revision: number;
  unit: 'second' | 'percent';
}>;

export type ReaderPositionReview = Readonly<{
  change: 'first' | 'forward' | 'behind' | 'same';
  saved: string | null;
  amount: string;
  measureId: ReaderPositionTarget['unit'];
  revision: number;
}>;

function readerMeasure(session: ReaderPositionSession, unit: ReaderPositionTarget['unit']) {
  if (session.mode !== 'scalar_amount' || session.state !== 'active') return;
  const measure = (session.measures ?? [session]).find((item) => item.unit === unit);
  if (!measure) return;
  const presentation = measure.presentation ?? measure;
  if (
    presentation.meaning !== 'known' ||
    presentation.dimension !== (unit === 'second' ? 'elapsed_seconds' : 'percent')
  )
    return;
  const recording = measure.presentation?.recording;
  if ((recording?.state ?? measure.recordingState) !== 'supported') return;
  const rules = recording ? recording.inputRules : measure.inputRules;
  if (rules) return { measure, rules };
}

/** Expose only currently writable units with their accepted meaning and a visible edition. */
export function readerPositionUnits(session: ReaderPositionSession) {
  return readerEditionId(session)
    ? (['second', 'percent'] as const).filter((unit) => readerMeasure(session, unit))
    : [];
}

/** Compare only the exact occurrence and unit the owner picked before opening the file. */
export function reviewReaderPosition(
  position: ReaderPosition,
  session: ReaderPositionSession,
  target: ReaderPositionTarget,
): ReaderPositionReview | null {
  const { sessionId, editionId, revision, unit } = target;
  if (
    !sessionId ||
    session.id !== sessionId ||
    !editionId ||
    readerEditionId(session) !== editionId ||
    session.revision !== revision ||
    (unit !== 'second' && unit !== 'percent')
  )
    return null;
  const admitted = readerMeasure(session, unit);
  if (!admitted) return null;
  const { measure, rules } = admitted;
  const amount = position[unit];
  if (amount === undefined || exactProgressDecimalIssue(amount, rules)) return null;
  if (measure.total !== null && exactProgressDecimalIssue(amount, { max: measure.total })) return null;

  const saved = measure.amount;
  const change =
    saved === null
      ? 'first'
      : Number(saved) === Number(amount)
        ? 'same'
        : Number(saved) > Number(amount)
          ? 'behind'
          : 'forward';
  return { change, saved, amount, measureId: unit, revision };
}
