import { progressListSession, recordedProgressPresentation } from './library-progress-labels';
import { emptyProgressJournal } from './empty-progress-journal';
import type { NativeProgressPresentation, NativeProgressSession } from '../../library/activity/progress/progress-reads';
import type { FakeRoute } from '../fake-modules';
import type { KernelRecording } from '../fake';

/** Constructed native responses for the mounted Progress interface, not API acceptance evidence. */
export type ProgressInterfaceScenario =
  | 'units'
  | 'audiobook'
  | 'clear'
  | 'refresh'
  | 'unknown'
  | 'failure'
  | 'conflict'
  | 'anotherDevice'
  | 'discoveryInterrupted'
  | 'readRefused'
  | 'readInterrupted';
export const progressInterfaceSubjectId = '0192f3a0-6c1e-7b2a-9d4e-000000001901';
export const progressInterfaceSessionId = '0192f3a0-6c1e-7b2a-9d4e-000000001902';
const versionId = '0192f3a0-6c1e-7b2a-9d4e-000000001903';
const earlierSessionId = '0192f3a0-6c1e-7b2a-9d4e-000000001904';
export const progressInterfaceCursor = 'progress-review/earlier+window==';

function presentation(unit: string, max: string): NativeProgressPresentation {
  return recordedProgressPresentation('scalar_amount', unit, 'en', {
    state: 'supported',
    inputRules: { min: '0', max, step: '1', total: 'optional' },
  });
}

type NativeMeasure = NonNullable<NativeProgressSession['measures']>[number] & {
  presentation: NativeProgressPresentation;
};
type Session = Omit<NativeProgressSession, 'measures'> & { measures: NativeMeasure[] };
type ChangeIntent =
  | { action: 'complete' | 'abandon' }
  | { amount: string; measureId?: string }
  | { clear: true; measureId?: string };
type Change = { id: string; revision: number; createdAt: string; intent: ChangeIntent };
const chapter = presentation('chapter', '24');
const volume = presentation('volume', '6');

function initialSession(scenario: ProgressInterfaceScenario): Session {
  const listening = scenario === 'audiobook';
  const measures: NativeMeasure[] = listening
    ? [
        {
          unit: 'second',
          amount: '3723',
          total: '18000',
          presentation: recordedProgressPresentation(
            'scalar_amount',
            'second',
            'en',
            {
              state: 'supported',
              inputRules: { min: '0', step: '1', total: 'optional' },
            },
            'book.reading',
          ),
        },
        {
          unit: 'percent',
          amount: '20.68',
          total: null,
          presentation: recordedProgressPresentation(
            'scalar_amount',
            'percent',
            'en',
            {
              state: 'supported',
              inputRules: { min: '0', max: '100', step: '0.01', total: 'forbidden' },
            },
            'book.reading',
          ),
        },
      ]
    : [
        { unit: 'chapter', amount: '10', total: '24', presentation: chapter },
        { unit: 'volume', amount: '2', total: '6', presentation: volume },
      ];
  if (scenario === 'unknown') {
    measures.push({
      unit: 'historic-leaf-x',
      amount: '12.250001',
      total: null,
      presentation: { meaning: 'unknown', structure: 'unverified', recording: { state: 'unavailable' } },
    });
  }
  return {
    id: progressInterfaceSessionId,
    subjectId: progressInterfaceSubjectId,
    versionSubjectId: versionId,
    mode: 'scalar_amount',
    unit: measures[0]!.unit,
    amount: measures[0]!.amount,
    total: measures[0]!.total,
    locator: null,
    position: null,
    completedUnitCount: 0,
    state: 'active',
    revision: 3,
    startedAt: '2026-10-18T09:30:00.000Z',
    completedAt: null,
    subject: { id: progressInterfaceSubjectId, type: 'schema:Book', label: 'The Glass Observatory' },
    versionSubject: listening
      ? { id: versionId, type: 'bf:Instance', label: 'English audiobook · unabridged, 2025' }
      : { id: versionId, type: 'schema:Book', label: 'English edition · revised 2025' },
    presentation: measures[0]!.presentation,
    measures,
  };
}

type ScenarioState = {
  scenario: ProgressInterfaceScenario;
  session: Session;
  reads: number;
  responseLost: boolean;
  changes: Change[];
  replays: Map<string, { body: string; response: KernelRecording }>;
};
let state: ScenarioState | undefined;

export function setProgressInterfaceScenario(scenario?: ProgressInterfaceScenario): void {
  state =
    scenario === undefined
      ? undefined
      : {
          scenario,
          session: initialSession(scenario),
          reads: 0,
          responseLost: false,
          changes: [
            {
              id: `${progressInterfaceSessionId}:2`,
              revision: 2,
              createdAt: '2026-10-19T18:00:00.000Z',
              intent:
                scenario === 'audiobook'
                  ? { measureId: 'second', amount: '3600' }
                  : { measureId: 'chapter', amount: '8' },
            },
          ],
          replays: new Map(),
        };
}

/** Mirror this exact Progress detail in Continue, with its native primary and secondary measures. */
export function prepareMeasuredProgressPreview(work?: { id: string; label: string }) {
  setProgressInterfaceScenario('units');
  const visit = state!;
  if (work) {
    visit.session.subjectId = work.id;
    visit.session.subject = { ...work, type: 'schema:Book' };
  }
  return {
    read(request: Request) {
      const {
        subject,
        versionSubject: _version,
        presentation: _presentation,
        measures: _measures,
        ...active
      } = visit.session;
      if (!subject || typeof subject.label !== 'string') throw new Error('Expected the Progress fixture title');
      return {
        subject: {
          id: subject.id,
          type: subject.type,
          types: [subject.type],
          creativeWork: true,
          label: { value: subject.label, language: 'en' },
          cover: null,
        },
        activeProgressSession: {
          ...active,
          presentation: recordedProgressPresentation(active.mode, active.unit, request),
        },
      };
    },
    release() {
      if (state === visit) setProgressInterfaceScenario();
    },
  };
}

function earlierSession(current: Session): Session {
  return {
    ...current,
    id: earlierSessionId,
    state: 'completed',
    amount: '18',
    startedAt: '2026-08-01T09:30:00.000Z',
    completedAt: '2026-08-20T16:00:00.000Z',
    measures: current.measures.map((measure) => ({
      ...measure,
      amount: measure.unit === 'chapter' ? '18' : measure.amount,
    })),
  };
}

function localized(session: Session, request: Request): Session {
  const result = structuredClone(session);
  for (const measure of result.measures) {
    if (measure.presentation.meaning !== 'known') continue;
    measure.presentation = recordedProgressPresentation(
      result.mode,
      measure.unit,
      request,
      measure.presentation.recording,
      session.unit === 'second' ? 'book.reading' : 'fixture.reading',
    );
    if (measure.unit === result.unit) result.presentation = measure.presentation;
  }
  return result;
}

function savedResponse(session: Session, request: Request): KernelRecording {
  return { status: 200, progressSession: localized(session, request) };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/progressSessionDiscovery',
    story: ({ request }) => {
      if (!state) return;
      if (state.scenario === 'discoveryInterrupted') {
        state.scenario = 'units';
        return { status: 503, code: 'unavailable' };
      }
      const query = new URL(request.url).searchParams;
      const sessions = [state.session, earlierSession(state.session)].filter(
        (session) =>
          (!query.has('state') || session.state === query.get('state')) &&
          (!query.has('subjectId') || session.subjectId === query.get('subjectId')) &&
          (!query.has('mode') || session.mode === query.get('mode')) &&
          !query.has('profileId'),
      );
      return {
        status: 200,
        viewerState: 'signed_in',
        next: null,
        progressSessions: sessions.map((session) => {
          const read = { allowed: true, reason: null };
          const write = session.state === 'active' ? read : { allowed: false, reason: 'session_not_active' };
          return {
            ...localized(session, request),
            allowedActions: { open: read, edit: write, complete: write, abandon: write },
          };
        }),
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/progressSessions',
    story: ({ request }) => {
      if (!state) return;
      const query = new URL(request.url).searchParams;
      if (query.get('subjectId') !== state.session.subjectId) return;
      const cursor = query.get('cursor');
      const session = localized(
        cursor === progressInterfaceCursor ? earlierSession(state.session) : state.session,
        request,
      );
      return {
        status: 200,
        progressSessions: [query.get('presentation') === 'FULL' ? progressListSession(session) : session],
        next: cursor === progressInterfaceCursor ? null : progressInterfaceCursor,
      };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/progressSessions\/([^/]+)$/,
    story: ({ match, request }) => {
      if (!state) return;
      if (match?.[1] === earlierSessionId) return savedResponse(earlierSession(state.session), request);
      if (match?.[1] !== progressInterfaceSessionId) return;
      if (state.scenario === 'readRefused') return { status: 403, code: 'forbidden' };
      state.reads += 1;
      if (
        (state.scenario === 'readInterrupted' ||
          (state.scenario === 'anotherDevice' && state.session.revision === 4)) &&
        state.reads === 2
      )
        return { status: 503, code: 'unavailable' };
      // The next explicit current read represents a save from another device. No timer or producer call runs.
      if (state.scenario === 'refresh' && state.reads === 2 && state.session.revision === 3) {
        state.session = {
          ...state.session,
          revision: 4,
          amount: '11',
          measures: state.session.measures.map((measure) => ({
            ...measure,
            amount: measure.unit === 'chapter' ? '11' : '3',
          })),
        };
      }
      return savedResponse(state.session, request);
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/progressSessions\/([^/]+)\/journal$/,
    story: ({ match }) => {
      const sessionId = match?.[1];
      if (!state || (sessionId !== progressInterfaceSessionId && sessionId !== earlierSessionId)) return;
      const journal = emptyProgressJournal(sessionId);
      return { status: 200, journal };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/progressSessions\/([^/]+)\/changes$/,
    story: ({ match }) => {
      if (!state || (match?.[1] !== progressInterfaceSessionId && match?.[1] !== earlierSessionId)) return;
      return {
        status: 200,
        changes: match?.[1] === earlierSessionId ? [] : structuredClone(state.changes),
        next: null,
      };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/progressSessions\/([^/]+)\/completedUnits$/,
    story: ({ match }) => {
      if (!state || (match?.[1] !== progressInterfaceSessionId && match?.[1] !== earlierSessionId)) return;
      return { status: 200, completedUnits: [], next: null };
    },
  },
  {
    method: 'POST',
    path: new RegExp(`^/v1/progressSessions/${progressInterfaceSessionId}:(record|complete|abandon)$`),
    story: async ({ match, request }) => {
      const current = state;
      const action = match?.[1];
      if (!current || !action) return;
      const payload = await request.text();
      const body = action + ':' + payload;
      const replayKey = request.headers.get('idempotency-key')!;
      const replay = current.replays.get(replayKey);
      if (replay) {
        return replay.body === body ? structuredClone(replay.response) : { status: 409, code: 'idempotency_conflict' };
      }
      const data = JSON.parse(payload) as { revision: number; measureId?: string; amount?: string; clear?: true };
      if (current.scenario === 'anotherDevice' && current.session.revision === 3) {
        current.session = {
          ...current.session,
          revision: 4,
          amount: '11',
          measures: current.session.measures.map((measure) =>
            measure.unit === 'chapter' ? { ...measure, amount: '11' } : measure,
          ),
        };
        current.changes.unshift({
          id: current.session.id + ':4',
          revision: 4,
          createdAt: '2026-11-14T09:29:00.000Z',
          intent: { measureId: 'chapter', amount: '11' },
        });
      }
      // Another device changes volumes after the first chapter command, before the second write.
      if (current.scenario === 'conflict' && current.session.revision === 4 && data.measureId === 'volume') {
        current.session = {
          ...current.session,
          revision: 5,
          measures: current.session.measures.map((measure) =>
            measure.unit === 'volume' ? { ...measure, amount: '3' } : measure,
          ),
        };
        current.changes.unshift({
          id: current.session.id + ':5',
          revision: 5,
          createdAt: '2026-11-14T09:31:00.000Z',
          intent: { measureId: 'volume', amount: '3' },
        });
      }
      if (data.revision !== current.session.revision) return { status: 409, code: 'conflict' };
      const revision = current.session.revision + 1;
      const createdAt = '2026-11-14T09:30:00.000Z';
      let intent: ChangeIntent;
      if (action === 'complete' || action === 'abandon') {
        current.session = {
          ...current.session,
          revision,
          state: action === 'complete' ? 'completed' : 'abandoned',
          completedAt: action === 'complete' ? createdAt : null,
        };
        intent = { action };
      } else {
        const unit = data.measureId ?? current.session.unit;
        const amount = data.clear ? null : data.amount!;
        const clearAll = data.clear && data.measureId === undefined;
        current.session = {
          ...current.session,
          revision,
          amount: unit === current.session.unit ? amount : current.session.amount,
          measures: current.session.measures.map((measure) =>
            clearAll || measure.unit === unit ? { ...measure, amount } : measure,
          ),
        };
        const target = data.measureId === undefined ? {} : { measureId: data.measureId };
        intent = data.clear ? { ...target, clear: true } : { ...target, amount: amount! };
      }
      current.changes.unshift({ id: `${current.session.id}:${revision}`, revision, createdAt, intent });
      const response = savedResponse(current.session, request);
      current.replays.set(replayKey, { body, response });
      if (current.scenario === 'failure' && !current.responseLost) {
        current.responseLost = true;
        return { status: 503, code: 'unavailable' };
      }
      return response;
    },
  },
];
