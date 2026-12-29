import { readingInsightsExample } from '../../library/activity/statistics/reading-insights/story-values';
import { watchlist, newViewing } from './film-watchlist';
import { progressListSession, recordedProgressPresentation } from './library-progress-labels';
import type { DiaryOccurrence, DiaryPage } from '@rezics/client';
import type { ProgressSessionJournal, ProgressSessionJournalPatch } from '@rezics/progress';
import type { NativeProgressSession } from '../../library/activity/progress/progress-reads';
import type { ConsumptionSummary, ReportedYearSummary } from '../../library/activity/private-diary/native';
import type { KernelRecording } from '../fake';
import type { FakeRoute } from '../fake-modules';

/** Opt-in constructed native shapes for manual actual-route review; no native acceptance claim. */
export type PrivateDiaryScenario =
  | 'film'
  | 'reading'
  | 'undated'
  | 'dates-unavailable'
  | 'busy'
  | 'deep'
  | 'backdated'
  | 'first-use'
  | 'long-note'
  | 'subject-unavailable'
  | 'sparse'
  | 'failed-save'
  | 'failed-readback'
  | 'write-denied'
  | 'reopen'
  | 'already-reopened'
  | 'conflict'
  | 'conflict-retry'
  | 'unavailable';
export const diarySessionId = '0192f3a0-6c1e-7b2a-9d4e-000000002001';
const secondId = '0192f3a0-6c1e-7b2a-9d4e-000000002002';
const thirdId = '0192f3a0-6c1e-7b2a-9d4e-000000002003';
const olderId = '0192f3a0-6c1e-7b2a-9d4e-000000002004';
const subjectId = '0192f3a0-6c1e-7b2a-9d4e-000000002101';
const versionId = '0192f3a0-6c1e-7b2a-9d4e-000000002102';
export const diarySparseCursor = 'private-history/sparse+window==';
export const diaryOlderCursor = 'private-history/older+window==';
export const diaryOriginalReflection = '雨の夜に読み終えた。\nThe quiet ending stayed with me longer than I expected.';
export const diaryLongReflection = [
  diaryOriginalReflection,
  '第一章を読み返すと、風景の描写が登場人物の気持ちと重なって見える。'.repeat(8),
  '讀到這裡才明白，原來那些看似平凡的對話，都留下了日後重讀的線索。'.repeat(8),
  'The final scene changes how I remember the first chapter. '.repeat(14),
  '마지막 장면을 떠올리며 첫 장을 다시 읽고 싶다. '.repeat(8),
  'تظل التفاصيل الصغيرة حاضرة بعد انتهاء القراءة.',
  '<em>This stays literal private text.</em>',
].join('\n\n');

const baseSession = {
  id: diarySessionId,
  subjectId,
  versionSubjectId: versionId,
  mode: 'scalar_amount',
  unit: 'chapter',
  amount: '18',
  total: '24',
  locator: null,
  position: null,
  completedUnitCount: 0,
  state: 'completed',
  revision: 7,
  startedAt: '2026-11-13T18:30:00.000Z',
  completedAt: '2026-11-14T01:12:00.000Z',
  subject: { id: subjectId, type: 'schema:Book', label: '夜の図書館 — Notes from a quiet city' },
  versionSubject: { id: versionId, type: 'schema:Book', label: '文庫版 · 2024' },
} satisfies NativeProgressSession;

function originalRows(): DiaryOccurrence[] {
  return [
    {
      id: diarySessionId,
      subjectId,
      versionSubjectId: versionId,
      state: 'completed',
      revision: 7,
      recordedStartedAt: baseSession.startedAt,
      recordedCompletedAt: baseSession.completedAt,
      subject: { id: subjectId, label: '夜の図書館 — Notes from a quiet city', language: 'ja' },
      versionSubject: { id: versionId, label: '文庫版 · 2024', language: 'ja' },
      reportedDates: {
        availability: 'available',
        revision: 3,
        startDate: { year: 2026, month: 11 },
        finishDate: { year: 2026, month: 11, day: 14 },
      },
      assessment: { meaningRevision: 1, units: 17 },
    },
    {
      id: secondId,
      subjectId,
      versionSubjectId: null,
      state: 'active',
      revision: 2,
      recordedStartedAt: '2026-11-13T08:20:00.000Z',
      recordedCompletedAt: null,
      subject: { id: subjectId, label: '夜の図書館 — Notes from a quiet city', language: 'ja' },
      versionSubject: null,
      reportedDates: { availability: 'available', revision: 1, startDate: { year: 2026 }, finishDate: null },
      assessment: { meaningRevision: 1, units: null },
    },
    {
      id: thirdId,
      subjectId,
      versionSubjectId: null,
      state: 'abandoned',
      revision: 5,
      recordedStartedAt: '2026-11-02T09:00:00.000Z',
      recordedCompletedAt: null,
      subject: null,
      versionSubject: null,
      reportedDates: { availability: 'unavailable' },
    },
    {
      id: olderId,
      subjectId,
      versionSubjectId: null,
      state: 'completed',
      revision: 4,
      recordedStartedAt: '2026-10-21T20:10:00.000Z',
      recordedCompletedAt: '2026-10-30T21:00:00.000Z',
      subject: { id: subjectId, label: '夜の図書館 — Notes from a quiet city', language: 'ja' },
      versionSubject: null,
      reportedDates: { availability: 'available', revision: 2, startDate: null, finishDate: { year: 2026 } },
      assessment: { meaningRevision: 1, units: 0 },
    },
  ];
}

type State = {
  scenario: PrivateDiaryScenario;
  journals: Map<string, ProgressSessionJournal>;
  reads: number;
  patches: { key: string; body: string }[];
  replays: Map<string, { body: string; response: KernelRecording }>;
  loseJournalReply: boolean;
  failed: boolean;
  conflicted: boolean;
  reopened?: string;
  viewings: DiaryOccurrence[];
  compareDates?: boolean;
  reactionReads?: number;
};
let state: State | undefined;
export function setPrivateDiaryScenario(scenario?: PrivateDiaryScenario, loseJournalReply = false) {
  state =
    scenario === undefined
      ? undefined
      : {
          scenario,
          journals: new Map(),
          viewings: [],
          reads: 0,
          patches: [],
          replays: new Map(),
          loseJournalReply,
          failed: false,
          conflicted: false,
        };
}
export function privateDiaryStoryActivity() {
  return { reads: state?.reads ?? 0, patches: state?.patches.slice() ?? [] };
}
// Both months have a full page before the paperback and another after it. The
// morning reading of the same work must remain distinct when its dates change.
function pastReadings(rows: DiaryOccurrence[], finishYear: number): DiaryOccurrence[] {
  const paperback = rows[0]!;
  const titles = [
    'The Left Hand of Darkness',
    'The Memory Police',
    'The Paper Menagerie',
    'The Dispossessed',
    'The City & the City',
  ];
  const entries: DiaryOccurrence[] = [
    paperback,
    {
      ...rows[1]!,
      state: 'completed',
      recordedStartedAt: '2026-11-13T15:35:00.000Z',
      recordedCompletedAt: '2026-11-13T16:00:00.000Z',
      reportedDates: { availability: 'available', revision: 0, startDate: null, finishDate: null },
    },
    {
      ...rows[3]!,
      recordedStartedAt: '2026-11-13T08:20:00.000Z',
      recordedCompletedAt: '2026-11-13T10:40:00.000Z',
      reportedDates: {
        availability: 'available',
        revision: 2,
        startDate: null,
        finishDate: { year: 2026, month: 11, day: 13 },
      },
    },
  ];
  for (const month of [11, 12]) {
    for (let index = 0; index < 51; ++index) {
      const id = '0192f3a0-6c1e-7b2a-9d4e-00000000' + (month * 100 + index);
      const work = index % titles.length;
      const subject =
        index === 0
          ? paperback.subject!
          : { id: '0192f3a0-6c1e-7b2a-9d4e-00000000230' + work, label: titles[work]!, language: 'en' };
      const time = Date.UTC(2026, 10, 26, 12 - index * 12);
      entries.push({
        ...paperback,
        id,
        subjectId: subject.id,
        subject,
        versionSubjectId: null,
        versionSubject: null,
        recordedStartedAt: new Date(time).toISOString(),
        recordedCompletedAt: new Date(time + 3600000).toISOString(),
        reportedDates: {
          availability: 'available',
          revision: 1,
          startDate: null,
          finishDate: { year: finishYear, month },
        },
      });
    }
  }
  return entries.sort((a, b) => b.recordedStartedAt.localeCompare(a.recordedStartedAt) || b.id.localeCompare(a.id));
}

// The Criterion release of Brazil includes both cuts. Dates and private records are illustrative.
function filmRows(rows: DiaryOccurrence[]): DiaryOccurrence[] {
  const film = { id: subjectId, label: 'Brazil', language: 'en', film: true as const };
  const director = { id: versionId, label: 'Director’s cut · 143 min', language: 'en' };
  const studio = { id: '0192f3a0-6c1e-7b2a-9d4e-000000002103', label: 'Love Conquers All · 94 min', language: 'en' };
  const viewings: DiaryOccurrence[] = [
    { ...rows[0]!, subject: film, versionSubject: director },
    {
      ...rows[1]!,
      subject: film,
      versionSubjectId: studio.id,
      versionSubject: studio,
      state: 'completed',
      recordedCompletedAt: '2026-11-13T10:00:00.000Z',
      reportedDates: { availability: 'available', revision: 1, startDate: null, finishDate: { year: 2025, month: 9 } },
    },
    { ...rows[3]!, subject: film },
  ];
  const books = pastReadings(rows, 2026)
    .filter((row) => row.subjectId !== subjectId)
    .slice(0, 22);
  return [
    ...viewings,
    ...books.map((row, index) => ({
      ...row,
      recordedStartedAt: new Date(Date.UTC(2026, 9, 20 - index, 16)).toISOString(),
      recordedCompletedAt: new Date(Date.UTC(2026, 9, 20 - index, 17)).toISOString(),
    })),
    {
      ...rows[2]!,
      subject: film,
      versionSubjectId: '0192f3a0-6c1e-7b2a-9d4e-000000002104',
      state: 'completed',
      recordedStartedAt: '2026-09-10T12:00:00.000Z',
      recordedCompletedAt: '2026-09-10T14:30:00.000Z',
      reportedDates: { availability: 'available', revision: 0, startDate: null, finishDate: null },
    },
  ];
}

const withheldViewing = '0192f3a0-6c1e-7b2a-9d4e-000000002818';

// Only the date comparison story spans multiple pages of one film in Completed.
export function setViewingDatesStory() {
  setPrivateDiaryScenario('film');
  if (!state) return;
  state.compareDates = true;
  const [first, , unlinked] = filmRows(originalRows());
  const namesake = watchlist[1]!;
  const otherCut = { ...first!.versionSubject!, id: '0192f3a0-6c1e-7b2a-9d4e-000000002905' };
  state.viewings = [
    {
      ...unlinked!,
      id: '0192f3a0-6c1e-7b2a-9d4e-000000002900',
      subjectId: namesake.id,
      subject: { id: namesake.id, label: namesake.title, language: 'en', film: true },
      recordedStartedAt: '2026-11-13T14:00:00.000Z',
      recordedCompletedAt: '2026-11-13T16:00:00.000Z',
    },
    ...Array.from({ length: 20 }, (_, index): DiaryOccurrence => ({
      ...(index < 17 ? unlinked! : first!),
      id: '0192f3a0-6c1e-7b2a-9d4e-00000000' + (2801 + index),
      ...(index === 19 ? { versionSubjectId: otherCut.id, versionSubject: otherCut } : {}),
      recordedStartedAt: new Date(Date.UTC(2026, 9, 17 - index, 18)).toISOString(),
      recordedCompletedAt: new Date(Date.UTC(2026, 9, 17 - index, 21)).toISOString(),
      reportedDates:
        index === 17
          ? { availability: 'unavailable' }
          : {
              availability: 'available',
              revision: 1,
              startDate: null,
              finishDate: index >= 18 ? { year: 2019 } : { year: 2024, month: 12, day: 20 - index },
            },
    })),
  ];
}

const repeatViewing = '0192f3a0-6c1e-7b2a-9d4e-000000002819';

// The later recording was backdated. The viewer revises the earlier entry elsewhere.
export function setViewingReactionsStory() {
  setViewingDatesStory();
  if (!state) return;
  state.reactionReads = 0;
  state.journals.set(diarySessionId, {
    ...journal(state, diarySessionId),
    finishDate: { year: 2024, month: 5, day: 18 },
    startDate: null,
    reflection:
      'On the second watch I changed my mind.\nThe last scene gives him a way out, even if it lasts only a moment.',
    assessment: { meaningRevision: 1, units: 17 },
  });
  state.journals.set(repeatViewing, {
    ...journal(state, repeatViewing),
    finishDate: { year: 2024, month: 5, day: 18 },
    startDate: null,
    reflection: 'I was torn about the last scene. Is that smile a victory or a surrender?',
    assessment: { meaningRevision: 1, units: 12 },
  });
  const noScore = '0192f3a0-6c1e-7b2a-9d4e-000000002820';
  state.journals.set(noScore, { ...journal(state, noScore), assessment: { meaningRevision: 1, units: null } });
}

// A complete page without a match precedes four separate completions of one work.
function undatedRows(rows: DiaryOccurrence[]): DiaryOccurrence[] {
  const paperback = rows[0]!;
  const morning = rows[1]!;
  const missing = { availability: 'available', revision: 1, startDate: null, finishDate: null } as const;
  return [
    { ...morning, id: '0192f3a0-6c1e-7b2a-9d4e-000000002005', recordedStartedAt: '2026-12-18T13:00:00.000Z' },
    { ...rows[2]!, recordedStartedAt: '2026-12-15T09:00:00.000Z', reportedDates: missing },
    { ...rows[3]!, recordedStartedAt: '2026-12-04T20:10:00.000Z', recordedCompletedAt: '2026-12-11T21:00:00.000Z' },
    {
      ...morning,
      id: '0192f3a0-6c1e-7b2a-9d4e-000000002006',
      state: 'completed',
      recordedStartedAt: '2026-12-01T10:15:00.000Z',
      recordedCompletedAt: '2026-12-02T22:00:00.000Z',
      reportedDates: { ...missing, finishDate: { year: 2025, month: 6 } },
    },
    { ...paperback, reportedDates: { ...missing, revision: 3, startDate: { year: 2026, month: 11 } } },
    { ...morning, state: 'completed', recordedCompletedAt: '2026-11-13T16:00:00.000Z' },
    ...[9, 8].map((month): DiaryOccurrence => ({
      ...morning,
      id: '0192f3a0-6c1e-7b2a-9d4e-00000000200' + month,
      state: 'completed',
      recordedStartedAt: `2026-0${month}-13T10:00:00.000Z`,
      recordedCompletedAt: `2026-0${month}-14T11:00:00.000Z`,
      reportedDates: missing,
    })),
  ];
}

function scenarioRows(scenario?: PrivateDiaryScenario) {
  const rows = originalRows();
  if (scenario === 'undated') return undatedRows(rows);
  if (scenario === 'dates-unavailable')
    return rows.map((row): DiaryOccurrence => ({ ...row, reportedDates: { availability: 'unavailable' } }));
  if (scenario === 'film') return filmRows(rows);
  if (scenario === 'deep' || scenario === 'backdated') return pastReadings(rows, scenario === 'deep' ? 2026 : 2025);
  if (scenario !== 'busy') return rows;
  const additional = [
    ['The Left Hand of Darkness', 'en', '2026-11-13T16:30:00.000Z'],
    ['臺北人', 'zh-Hant', '2026-11-12T15:24:00.000Z'],
    ['Die unendliche Geschichte', 'de', '2026-11-12T11:30:00.000Z'],
    ['海辺のカフカ', 'ja', '2026-11-07T17:40:00.000Z'],
  ] as const;
  for (const [index, [label, language, recordedStartedAt]] of additional.entries()) {
    const subjectId = '0192f3a0-6c1e-7b2a-9d4e-00000000212' + index;
    rows.push({
      ...rows[1]!,
      subjectId,
      subject: { id: subjectId, label, language },
      id: '0192f3a0-6c1e-7b2a-9d4e-00000000202' + index,
      recordedStartedAt,
      state: index === 2 ? 'abandoned' : 'active',
      reportedDates: { availability: 'available', revision: 0, startDate: null, finishDate: null },
    });
  }
  return rows.sort((a, b) => b.recordedStartedAt.localeCompare(a.recordedStartedAt));
}
function journal(current: State, id: string): ProgressSessionJournal {
  const saved = current.journals.get(id);
  if (saved) return saved;
  const row = occurrences(current).find((item) => item.id === id)!;
  const dates = row.reportedDates.availability === 'available' ? row.reportedDates : null;
  return {
    sessionId: id,
    revision: dates?.revision ?? 0,
    startDate: dates?.startDate ?? null,
    finishDate: dates?.finishDate ?? null,
    reflection:
      id !== diarySessionId || current.scenario === 'first-use'
        ? null
        : current.scenario === 'long-note'
          ? diaryLongReflection
          : current.scenario === 'film'
            ? 'This time I noticed the sound of the ducts.'
            : diaryOriginalReflection,
    assessment: { meaningRevision: 1, units: row.assessment?.units ?? null },
  };
}
function occurrences(current: State): DiaryOccurrence[] {
  if (current.scenario === 'first-use') return [];
  const rows = [...current.viewings, ...scenarioRows(current.scenario)];
  if (current.compareDates) rows.sort((a, b) => b.recordedStartedAt.localeCompare(a.recordedStartedAt));
  return rows.map((original) => {
    const row =
      current.reopened && original.id === diarySessionId
        ? { ...original, state: 'active' as const, recordedCompletedAt: null, revision: original.revision + 1 }
        : original;
    const saved = current.journals.get(row.id);
    if (!saved) return row;
    const { revision, startDate, finishDate, assessment } = saved;
    return { ...row, reportedDates: { availability: 'available', revision, startDate, finishDate }, assessment };
  });
}
function rowFor(id: string) {
  return (state ? occurrences(state) : originalRows()).find((row) => row.id === id);
}
function sessionFor(id: string, scenario: PrivateDiaryScenario, request: Request): NativeProgressSession {
  const row = rowFor(id)!;
  if (scenario === 'film' && row.subject?.film) {
    return {
      ...baseSession,
      id,
      state: row.state,
      subjectId: row.subjectId,
      revision: row.revision,
      startedAt: row.recordedStartedAt,
      completedAt: row.recordedCompletedAt,
      unit: 'minute',
      amount: null,
      total: null,
      versionSubjectId: row.versionSubjectId,
      presentation: recordedProgressPresentation(
        'scalar_amount',
        'minute',
        request,
        {
          state: 'supported',
          inputRules: { min: '0', step: '1', total: 'optional' },
        },
        'anime.film',
      ),
      subject: row.subject.label ? { id: row.subjectId, type: 'schema:Movie', label: row.subject.label } : null,
      versionSubject: row.versionSubject?.label
        ? { id: row.versionSubject.id, type: 'rezics:AnimeRelease', label: row.versionSubject.label }
        : null,
    };
  }
  const unavailable = scenario === 'subject-unavailable' || row.subject === null;
  return {
    ...baseSession,
    presentation: recordedProgressPresentation(baseSession.mode, baseSession.unit, request, {
      state: 'supported',
      inputRules: { min: '0', step: '1', total: 'optional' },
    }),
    id,
    state: row.state,
    revision: row.revision,
    startedAt: row.recordedStartedAt,
    completedAt: row.recordedCompletedAt,
    versionSubjectId: row.versionSubjectId,
    subjectId: row.subjectId,
    subject: unavailable ? null : { id: row.subjectId, type: 'schema:Book', label: row.subject!.label! },
    versionSubject: row.versionSubject ? baseSession.versionSubject : null,
    ...(id === thirdId
      ? ({
          unit: 'historic-leaf-x',
          amount: '12.250001',
          total: null,
          presentation: { meaning: 'unknown', structure: 'unverified', recording: { state: 'unavailable' } },
        } as const)
      : {}),
  };
}
const summary: ConsumptionSummary = {
  scope: 'retained_native_sessions',
  completedOccurrences: '2',
  distinctCompletedSubjects: '1',
  repeatOccurrences: '1',
  completedOccurrencesWithUnknownProfile: '0',
  coverage: { nativeSessions: 'complete', otherHistory: 'unavailable', unitMeaning: 'not_evaluated' },
  currentness: { state: 'snapshot', revision: 'diary-constructed-1' },
};
// Every changed journal advances the shared native observation, even a reflection-only correction.
function currentness(current: State) {
  const revisions = Array.from(current.journals.values(), (value) => value.revision);
  return {
    state: 'snapshot' as const,
    revision: [summary.currentness.revision, current.reopened ? 1 : 0, ...revisions].join('-'),
  };
}
function completionCounts(entries: { subjectId: string }[]) {
  const distinct = new Set(entries.map((entry) => entry.subjectId)).size;
  return {
    completedOccurrences: String(entries.length),
    distinctCompletedSubjects: String(distinct),
    repeatOccurrences: String(entries.length - distinct),
  };
}
function yearSummary(current: State, year: number): ReportedYearSummary {
  const rows = occurrences(current);
  const completed = rows.filter((row) => row.state === 'completed');
  const finishes = completed.flatMap((row) =>
    row.reportedDates.availability === 'available' && row.reportedDates.finishDate
      ? [{ ...row.reportedDates.finishDate, subjectId: row.subjectId }]
      : [],
  );
  const selected = finishes.filter((date) => date.year === year);
  function counts(dates: typeof selected) {
    return {
      ...completionCounts(dates),
      completedOccurrencesWithUnknownProfile: '0',
      finishPrecision: {
        year: String(dates.filter((date) => date.month === undefined).length),
        month: String(dates.filter((date) => date.month !== undefined && date.day === undefined).length),
        day: String(dates.filter((date) => date.day !== undefined).length),
      },
    };
  }
  return {
    ...counts(selected),
    scope: 'retained_native_sessions',
    year,
    calendar: 'gregorian',
    dateSource: 'explicitly_reported_journal_finish',
    months: Array.from({ length: 12 }, (_, i) => ({
      ...counts(selected.filter((date) => date.month === i + 1)),
      month: i + 1,
    })),
    monthUnallocated: counts(selected.filter((date) => date.month === undefined)),
    coverage: {
      nativeSessions: 'complete',
      initializedSessions: String(rows.length),
      retainedSessions: String(rows.length),
      completedOccurrencesWithMissingFinish: String(completed.length - finishes.length),
      completedOccurrencesWithUnsupportedFinish: '0',
      otherHistory: 'unavailable',
      unitMeaning: 'not_evaluated',
    },
    currentness: currentness(current),
  };
}
const headers = { 'cache-control': 'private, no-store' };
export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: /^\/v1\/(progressSessions|progressSessionDiscovery)$/,
    story: ({ request }) => {
      const { pathname, searchParams: query } = new URL(request.url);
      const work = query.get('subjectId');
      if (state?.scenario !== 'film' || !watchlist.some((film) => film.id === work)) return;
      const presentList = pathname === '/v1/progressSessions' && query.get('presentation') === 'FULL';
      const progressSessions = occurrences(state)
        .filter((row) => row.subjectId === work && (!query.has('state') || row.state === query.get('state')))
        .map((row) => {
          const session = sessionFor(row.id, 'film', request);
          if (presentList) return progressListSession(session);
          const finish =
            row.state === 'active' ? { allowed: true, reason: null } : { allowed: false, reason: 'session_not_active' };
          return {
            ...session,
            allowedActions: {
              open: { allowed: true, reason: null },
              edit: { allowed: true, reason: null },
              complete: finish,
              abandon: finish,
            },
          };
        });
      const offset = state.compareDates && query.get('cursor') === diaryOlderCursor ? 20 : 0;
      const next = state.compareDates && progressSessions.length > offset + 20 ? diaryOlderCursor : null;
      return {
        status: 200,
        ...(!presentList && { viewerState: 'signed_in' }),
        progressSessions: state.compareDates ? progressSessions.slice(offset, offset + 20) : progressSessions,
        next,
        headers,
      };
    },
  },
  {
    method: 'POST',
    path: '/v1/progressSessions',
    story: async ({ request }) => {
      const current = state;
      if (current?.scenario !== 'film') return;
      const key = request.headers.get('idempotency-key')!;
      const text = await request.text();
      const replay = current.replays.get(key);
      if (replay)
        return replay.body === text
          ? structuredClone(replay.response)
          : { status: 422, code: 'idempotency_conflict', headers };
      const body = JSON.parse(text) as Parameters<typeof newViewing>[0];
      const row = newViewing(body, occurrences(current));
      if (!row) return { status: 400, code: 'invalid_request', headers };
      current.viewings.unshift(row);
      const response = { status: 201, progressSession: sessionFor(row.id, 'film', request), headers };
      current.replays.set(key, { body: text, response });
      return response;
    },
  },
  {
    method: 'POST',
    path: /^\/v1\/progressSessions\/([^/]+):(complete|abandon)$/,
    story: async ({ request, match }) => {
      const row = state?.viewings.find((item) => item.id === match?.[1]);
      if (!row) return;
      const { revision } = (await request.json()) as { revision: number };
      if (row.revision !== revision || row.state !== 'active') return { status: 409, code: 'conflict', headers };
      row.state = match?.[2] === 'complete' ? 'completed' : 'abandoned';
      row.revision++;
      row.recordedCompletedAt = row.state === 'completed' ? new Date().toISOString() : null;
      return { status: 200, progressSession: sessionFor(row.id, 'film', request), headers };
    },
  },
  {
    method: 'GET',
    path: '/v1/libraryDiary',
    story: ({ request }) => {
      if (!state) return;
      state.reads++;
      if (state.scenario === 'unavailable' && state.reads === 1)
        return { status: 503, code: 'dependency_unavailable', headers };
      const query = new URL(request.url).searchParams;
      const cursor = query.get('cursor');
      let rows = occurrences(state);
      if (query.has('year') && state.scenario === 'dates-unavailable')
        return { status: 503, code: 'dependency_unavailable', headers };
      if (query.has('year'))
        rows = rows.filter(
          (row) =>
            row.reportedDates.availability === 'available' &&
            row.state === 'completed' &&
            row.reportedDates.finishDate?.year === Number(query.get('year')),
        );
      if (query.has('month'))
        rows = rows.filter(
          (row) =>
            row.reportedDates.availability === 'available' &&
            (query.get('month') === 'unallocated'
              ? row.reportedDates.finishDate?.month === undefined
              : row.reportedDates.finishDate?.month === Number(query.get('month'))),
        );
      const sparse = state.scenario === 'sparse' && !cursor;
      const limit =
        state.scenario === 'deep' || state.scenario === 'backdated' || state.scenario === 'film'
          ? Number(query.get('limit') ?? 20)
          : state.scenario === 'undated'
            ? 4
            : state.scenario === 'busy'
              ? 10
              : 3;
      const startAt = query.get('startAt');
      let start = 0;
      if (cursor === diaryOlderCursor) start = limit;
      else if (cursor?.startsWith('past-')) start = Number(cursor.slice(5));
      else if (startAt) start = rows.findIndex((row) => row.id === startAt);
      const end = start + limit;
      let next: string | null = null;
      if (sparse) next = diarySparseCursor;
      else if (start >= 0 && end < rows.length) next = end === limit ? diaryOlderCursor : `past-${end}`;
      const page: DiaryPage = {
        occurrences: sparse || start < 0 ? [] : rows.slice(start, end),
        order: 'recorded_started_desc_id_desc',
        ...(query.has('year') ? { currentness: currentness(state) } : {}),
        next,
        continuation: 'diary-constructed-continuation',
        expiresAt: '2099-01-01T00:00:00.000Z',
      };
      return { status: 200, ...page, headers };
    },
  },
  {
    method: 'POST',
    path: '/v1/libraryDiary:cancel',
    story: () => (state ? { status: 200, cancelled: true, headers } : undefined),
  },
  {
    method: 'GET',
    path: '/v1/libraryConsumptionSummary',
    story: () =>
      state
        ? {
            status: 200,
            ...summary,
            ...completionCounts(occurrences(state).filter((entry) => entry.state === 'completed')),
            currentness: currentness(state),
            headers,
          }
        : undefined,
  },
  {
    method: 'GET',
    path: '/v1/libraryReadingInsights',
    story: ({ request }) => {
      if (state?.scenario !== 'undated') return;
      const year = Number(new URL(request.url).searchParams.get('year'));
      const failed = { status: 'failed', reason: 'dependency_unavailable' };
      return {
        status: 200,
        scope: 'private_reading_insights',
        year,
        actions: readingInsightsExample(year).actions,
        panels: {
          reportedYear: { status: 'received', value: yearSummary(state, year) },
          allTime: failed,
          profiles: failed,
          currentProgress: failed,
          assessments: failed,
        },
        headers,
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/libraryYearlyCompletionGoal',
    story: ({ request }) => {
      if (state?.scenario !== 'undated') return;
      const year = Number(new URL(request.url).searchParams.get('year'));
      return {
        status: 200,
        year,
        metric: 'completed_consumption_occurrences',
        viewer: {
          state: 'owner',
          actions: {
            editTarget: { allowed: true },
            clearTarget: { allowed: true },
            navigateYear: { allowed: true },
          },
        },
        target: { state: 'set', target: 8, revision: '3' },
        progress: { state: 'available', summary: yearSummary(state, year) },
        headers,
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/libraryReportedYearSummary',
    story: ({ request }) =>
      state?.scenario === 'dates-unavailable'
        ? { status: 503, code: 'dependency_unavailable', headers }
        : state
          ? {
              status: 200,
              ...yearSummary(state, Number(new URL(request.url).searchParams.get('year'))),
              headers,
            }
          : undefined,
  },
  {
    method: 'POST',
    path: /^\/v1\/progressSessions\/([^/]+):retire$/,
    story: () => (state?.scenario === 'write-denied' ? { status: 403, code: 'forbidden', headers } : undefined),
  },
  {
    method: 'POST',
    path: /^\/v1\/progressSessions\/([^/]+):reopen$/,
    story: async ({ request, match }) => {
      const current = state;
      if (match![1] !== diarySessionId || !current) return;
      if (current.scenario === 'already-reopened') {
        current.reopened = 'other-device';
        return { status: 409, code: 'conflict', headers };
      }
      if (current.scenario !== 'reopen') return;
      const key = request.headers.get('idempotency-key');
      const body = (await request.json()) as { revision: number };
      if (!key || body.revision !== baseSession.revision || (current.reopened && current.reopened !== key))
        return { status: 409, code: 'conflict', headers };
      current.reopened = key;
      return { status: 200, progressSession: sessionFor(diarySessionId, current.scenario, request), headers };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/progressSessions\/([^/]+)$/,
    story: ({ match, request }) =>
      state && rowFor(match![1]!)
        ? { status: 200, progressSession: sessionFor(match![1]!, state.scenario, request), headers }
        : undefined,
  },
  {
    method: 'GET',
    path: /^\/v1\/progressSessions\/([^/]+)\/changes$/,
    story: ({ match }) => {
      if (!state) return;
      const id = match![1]!;
      const row = rowFor(id);
      if (!row) return;
      const intents = row.subject?.film ? [] : [{ amount: '18' }, { amount: '12' }, { clear: true }];
      return {
        status: 200,
        changes: intents.slice(0, Math.min(3, row.revision - 1)).map((intent, index) => ({
          id: `${id}:${row.revision - index - 1}`,
          revision: row.revision - index - 1,
          createdAt: new Date(new Date(row.recordedStartedAt).getTime() + (3 - index) * 3_600_000).toISOString(),
          intent,
        })),
        next: null,
        headers,
      };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/progressSessions\/([^/]+)\/completedUnits$/,
    story: ({ match }) =>
      state && rowFor(match![1]!) ? { status: 200, completedUnits: [], next: null, headers } : undefined,
  },
  {
    method: 'GET',
    path: /^\/v1\/progressSessions\/([^/]+)\/journal$/,
    story: ({ match }) => {
      if (!state || !rowFor(match![1]!)) return;
      if (state.compareDates && match![1] === withheldViewing) return { status: 403, code: 'forbidden', headers };
      if (
        !state.failed &&
        ((state.scenario === 'conflict-retry' && state.conflicted) ||
          (state.scenario === 'failed-readback' && state.replays.size > 0))
      ) {
        state.failed = true;
        return { status: 503, code: 'dependency_unavailable', headers };
      }
      if (state.reactionReads !== undefined && match![1] === repeatViewing && ++state.reactionReads === 3) {
        const earlier = journal(state, repeatViewing);
        state.journals.set(repeatViewing, {
          ...earlier,
          revision: earlier.revision + 1,
          reflection: 'I was torn about the last scene. Now I think that smile is a surrender.',
          assessment: { meaningRevision: 1, units: 13 },
        });
      }
      return { status: 200, journal: structuredClone(journal(state, match![1]!)), headers };
    },
  },
  {
    method: 'PATCH',
    path: /^\/v1\/progressSessions\/([^/]+)\/journal$/,
    story: async ({ request, match }) => {
      const current = state;
      const id = match![1]!;
      if (!current || !rowFor(id)) return;
      if (current.scenario === 'write-denied') return { status: 403, code: 'forbidden', headers };
      const body = await request.text();
      const key = request.headers.get('idempotency-key')!;
      current.patches.push({ key, body });
      const replay = current.replays.get(key);
      if (replay)
        return replay.body === body
          ? structuredClone(replay.response)
          : { status: 409, code: 'idempotency_conflict', headers };
      const value = journal(current, id);
      if ((current.scenario === 'conflict' || current.scenario === 'conflict-retry') && !current.conflicted) {
        current.conflicted = true;
        current.journals.set(id, {
          ...value,
          revision: value.revision + 1,
          reflection: 'A private correction from another device.',
          finishDate: { year: 2026 },
        });
        return { status: 409, code: 'conflict', headers };
      }
      const patch = JSON.parse(body) as ProgressSessionJournalPatch;
      if (patch.revision !== value.revision) return { status: 409, code: 'conflict', headers };
      const proposed: ProgressSessionJournal = {
        ...value,
        ...patch,
        assessment:
          patch.assessment === undefined
            ? value.assessment
            : { meaningRevision: 1, units: patch.assessment?.units ?? null },
      };
      const changed = (['startDate', 'finishDate', 'reflection', 'assessment'] as const).some(
        (field) => JSON.stringify(value[field]) !== JSON.stringify(proposed[field]),
      );
      const next = { ...proposed, revision: value.revision + (changed ? 1 : 0) };
      if (changed) current.journals.set(id, next);
      const response: KernelRecording = {
        status: 200,
        journal: { sessionId: id, revision: next.revision, changed },
        headers,
      };
      current.replays.set(key, { body, response });
      if ((current.scenario === 'failed-save' || current.loseJournalReply) && !current.failed) {
        current.failed = true;
        return { status: 503, code: 'dependency_unavailable', headers };
      }
      return response;
    },
  },
];
