import type { LibraryProfile } from '@rezics/definitions';
import {
  MAX_PROGRESS_MEASURES,
  parseSessionCreate,
  progressDecimalPattern,
  progressLocatorIssue,
} from '@rezics/progress';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import type { KernelClient } from '../index.ts';
import { checkSource, hostedSource } from './hosted-chapters.ts';
import {
  checkPage,
  confirmed,
  invalid,
  page,
  readBack,
  requireOperations,
  revision,
  uncertain,
  unexpected,
  vocabulary,
} from './library-requests.ts';
import { closed, command, id, language, result, tool, type AgentContext } from './runtime.ts';
import { observeSubject } from './subject-inspection.ts';

const mode = t.Union([t.Literal('scalar_amount'), t.Literal('cursor_position'), t.Literal('completed_units')]);
const state = t.Union([t.Literal('active'), t.Literal('completed'), t.Literal('abandoned')]);
const decimal = t.String({ maxLength: 19, pattern: progressDecimalPattern.source });
const measure = { unit: vocabulary, total: t.Optional(t.Union([decimal, t.Null()])) };
const session = { sessionId: id };
const window = t.Object({ ...session, ...page }, closed);
const reviewed = { ...session, ...confirmed, revision };
const manualUnit = t.String({ pattern: '^[A-Za-z0-9_.:~-]{1,128}$' });
const units = t.Array(manualUnit, { minItems: 1, maxItems: 100, uniqueItems: true });
const episodes = t.Array(id, { minItems: 1, maxItems: 20, uniqueItems: true });
const transitions = ['progress_session.complete', 'progress_session.abandon', 'progress_session.reopen'];
const transition = t.Union([t.Literal('complete'), t.Literal('abandon'), t.Literal('reopen')]);
const change = t.Union([
  t.Object({ measureId: vocabulary, amount: decimal }, closed),
  t.Object({ locator: t.String({ minLength: 1, maxLength: 256 }), position: decimal }, closed),
  t.Object({ add: units }, closed),
]);
const clear = t.Union([t.Object({ measureId: vocabulary }, closed), t.Object({ all: t.Literal(true) }, closed)]);

type Sessions = KernelClient['progressSessions'];
type Session = NonNullable<Awaited<ReturnType<ReturnType<Sessions>['get']>>['data']>['progressSession'];
const reviewedInput = t.Object(reviewed, closed);
type Reviewed = Static<typeof reviewedInput>;

function checkSession(row: Session, sessionId: string = row.id) {
  if (
    !Value.Check(id, sessionId) ||
    row.id !== sessionId ||
    !Value.Check(id, row.subjectId) ||
    (row.versionSubjectId !== null && !Value.Check(id, row.versionSubjectId)) ||
    !Value.Check(revision, row.revision) ||
    !Value.Check(mode, row.mode) ||
    !Value.Check(state, row.state) ||
    (row.measures !== undefined && (!Array.isArray(row.measures) || row.measures.length > MAX_PROGRESS_MEASURES)) ||
    (row.hostedSource !== undefined && !checkSource(row.hostedSource))
  )
    unexpected();
  return row;
}

function compact(row: Session) {
  const { subject, versionSubject, ...facts } = checkSession(row);
  // Do not attach a different edition's label to a historical identity.
  return {
    ...facts,
    subject: subject?.id === row.subjectId ? { id: subject.id, type: subject.type, label: subject.label } : null,
    versionSubject:
      versionSubject && versionSubject.id === row.versionSubjectId
        ? { id: versionSubject.id, type: versionSubject.type, label: versionSubject.label }
        : null,
  };
}

function checkEdits(add: string[] = [], remove: string[], max: number) {
  const ids = [...add, ...remove];
  if (ids.length > max || ids.length !== new Set(ids).size)
    invalid('Choose distinct additions and removals within one batch.');
}

export function progressTools(context: AgentContext) {
  const sessions = () => context.kernel().progressSessions;
  const point = (sessionId: string) => sessions()({ sessionId });
  async function verify(receipt: Session, sessionId: string, previous: number, expected: Session['state']) {
    if (
      receipt.id !== sessionId ||
      !Value.Check(id, sessionId) ||
      !Value.Check(id, receipt.subjectId) ||
      (receipt.versionSubjectId !== null && !Value.Check(id, receipt.versionSubjectId)) ||
      !Value.Check(mode, receipt.mode) ||
      !Value.Check(revision, receipt.revision) ||
      receipt.revision !== previous + 1 ||
      receipt.state !== expected
    )
      uncertain();
    if (expected === 'retired') return { receipt };
    return readBack(
      receipt,
      async () => {
        const row = checkSession(
          result(await point(sessionId).get({ query: { view: 'BASIC' } })).progressSession,
          sessionId,
        );
        if (
          row.subjectId !== receipt.subjectId ||
          row.versionSubjectId !== receipt.versionSubjectId ||
          row.mode !== receipt.mode ||
          row.unit !== receipt.unit
        )
          unexpected();
        return row;
      },
      (current) => current.revision === receipt.revision && current.state === receipt.state,
    );
  }

  async function record(
    { sessionId, key, revision }: Reviewed,
    intent: Omit<Parameters<ReturnType<Sessions>['$record']['post']>[0], 'revision'>,
  ) {
    const { progressSession } = result(await point(sessionId).$record.post({ revision, ...intent }, command(key)));
    // Clearing a completed or abandoned session preserves that state.
    if (intent.clear && !Value.Check(state, progressSession.state)) uncertain();
    return verify(progressSession, sessionId, revision, intent.clear ? progressSession.state : 'active');
  }

  async function recordEpisodes(
    { sessionId, key, revision }: Reviewed,
    intent: { add?: string[]; remove?: string[]; clear?: true },
  ) {
    const receipt = result(await point(sessionId).$recordEpisodes.post({ revision, ...intent }, command(key)));
    if (receipt.revision !== revision + 1) uncertain();
    return { sessionId, receipt };
  }

  return [
    tool(
      'library_profile',
      'Inspect the released progress modes, numeric rules and Copy choices for one exact Subject before creating a session or holding. Existing records have their own historical meaning and editing controls.',
      t.Object({ subjectId: id, language: t.Optional(language) }, closed),
      async (input) => {
        const { first, recheck } = await observeSubject(context.kernel(), input);
        const { type, revision, release } = first.subject;
        const definitions = result(await context.kernel().definitions.releases({ digest: release }).get());
        if (definitions.digest !== release || !Object.hasOwn(definitions.release.types, type)) unexpected();
        const profileId = definitions.release.types[type]!.library?.profileId;
        const profiles = definitions.release.libraryProfiles;
        const profile: LibraryProfile | undefined =
          profileId && profiles && Object.hasOwn(profiles, profileId) ? profiles[profileId] : undefined;
        if (profileId && profile?.id !== profileId) unexpected();
        const { summary } = await recheck();
        return {
          subjectId: input.subjectId,
          label: summary?.label ?? null,
          type,
          revision,
          release,
          profileId: profile?.id ?? null,
          progress: profile?.progress?.allowed ?? [],
          copies: profile?.copies?.kinds ?? [],
        };
      },
      { access: 'private', operations: ['subject.get', 'definitions.read_release'] },
    ),
    tool(
      'library_progress_list',
      'Discover private sessions and allowed actions. Optionally select an exact subjectId and at most one of state, mode or profileId. Follow next as cursor with unchanged filters. A reread has a separate session id.',
      t.Object(
        {
          ...page,
          subjectId: t.Optional(id),
          state: t.Optional(state),
          mode: t.Optional(mode),
          profileId: t.Optional(t.String({ minLength: 1, maxLength: 128 })),
        },
        closed,
      ),
      async ({ limit = 6, ...selection }) => {
        const { subjectId, state, mode, profileId } = selection;
        if ([state, mode, profileId].filter(Boolean).length > 1)
          invalid('Choose at most one of state, mode or profileId.');
        const query = { ...selection, limit };
        const data = result(await context.kernel().progressSessionDiscovery.get({ query }));
        checkPage(data.progressSessions, data.next, query);
        if (
          data.viewerState !== 'signed_in' ||
          data.progressSessions.some(
            (row) =>
              (subjectId && row.subjectId !== subjectId) ||
              (state && row.state !== state) ||
              (mode && row.mode !== mode),
          )
        )
          unexpected();
        return { progressSessions: data.progressSessions.map(compact), next: data.next };
      },
      { access: 'private', operations: ['progress_session.discovery'] },
    ),
    tool(
      'library_progress_for_subject',
      'Page sessions stored on this exact Subject and check whether any session names it as a version. hasVersionHistory alone cannot identify a parent, state or finish. Follow next as cursor.',
      t.Object({ subjectId: id, ...page }, closed),
      async ({ limit = 6, ...selection }) => {
        const query = { ...selection, limit, view: 'BASIC', checkHistory: 'VERSION' } as const;
        const data = result(await sessions().get({ query }));
        checkPage(data.progressSessions, data.next, query);
        if (typeof data.hasVersionHistory !== 'boolean') unexpected();
        for (const row of data.progressSessions) if (checkSession(row).subjectId !== query.subjectId) unexpected();
        return data;
      },
      { access: 'private', operations: ['progress_session.list'] },
    ),
    tool(
      'library_progress_get',
      'Open one exact session from Continue, discovery or diary. Check the revision, versionSubjectId, each measure and recording support. A missing hostedSource grants no chapter access.',
      t.Object(session, closed),
      async ({ sessionId }) => {
        const { progressSession } = result(
          await point(sessionId).get({ query: { view: 'FULL', presentation: 'FULL' } }),
        );
        if (progressSession.id !== sessionId) unexpected();
        return compact(progressSession);
      },
      { access: 'private', operations: ['progress_session.read'] },
    ),
    tool(
      'library_progress_changes',
      'Read one page of changes, clears and corrections in revision order, optionally after an observed revision. Keep afterRevision and limit fixed with next as cursor. Gaps can represent other actions. Check current state separately.',
      t.Object({ ...session, ...page, afterRevision: t.Optional(revision) }, closed),
      async ({ sessionId, limit = 6, ...rest }) => {
        const query = { ...rest, limit };
        const data = result(await point(sessionId).changes.get({ query }));
        checkPage(data.changes, data.next, query);
        let previous = rest.afterRevision ?? 0;
        for (const row of data.changes) {
          if (
            !Value.Check(revision, row.revision) ||
            row.id !== sessionId + ':' + row.revision ||
            row.revision <= previous
          )
            unexpected();
          previous = row.revision;
        }
        return { sessionId, changes: data.changes, next: data.next };
      },
      { access: 'private', operations: ['progress_session.changes'] },
    ),
    tool(
      'library_progress_units',
      'Page manual completed-unit IDs for this session. Preserve sparse IDs and follow next as cursor. Use library_progress_episodes for catalogue Episodes.',
      window,
      async ({ sessionId, limit = 6, ...rest }) => {
        const query = { ...rest, limit };
        const data = result(await point(sessionId).completedUnits.get({ query }));
        checkPage(data.completedUnits, data.next, query);
        if (data.completedUnits.some((unit) => !Value.Check(manualUnit, unit))) unexpected();
        return { sessionId, completedUnits: data.completedUnits, next: data.next };
      },
      { access: 'private', operations: ['progress_session.units'] },
    ),
    tool(
      'library_progress_episodes',
      'Page marked catalogue Episodes with next as cursor, or inspect up to 20 exact Episode Subject IDs without cursor or limit. Null completion is unknown. Keep detached and unavailable rows distinct.',
      t.Object({ ...session, ...page, ids: t.Optional(episodes) }, closed),
      async ({ sessionId, ids, cursor, limit }) => {
        if (ids && (cursor || limit)) invalid('Use exact Episode IDs or a page.');
        const query = ids ? { ids: ids.join(',') } : { limit: limit ?? 6, ...(cursor && { cursor }) };
        const data = result(await point(sessionId).episodes.get({ query }));
        checkPage(data.episodes, data.next, { ...(cursor && { cursor }), limit: ids?.length ?? limit ?? 6 });
        if (
          !Value.Check(revision, data.revision) ||
          (ids && (data.next !== null || data.episodes.length !== ids.length))
        )
          unexpected();
        for (const [i, row] of data.episodes.entries()) {
          if (
            row.membership === 'unavailable'
              ? row.episodeSubjectId !== null || row.completed !== null
              : !Value.Check(id, row.episodeSubjectId) || (ids && row.episodeSubjectId !== ids[i])
          )
            unexpected();
        }
        return { sessionId, episodes: data.episodes, revision: data.revision, next: data.next };
      },
      { access: 'private', operations: ['progress_session.episodes'] },
    ),
    tool(
      'library_progress_start',
      'Confirm a new private session with a supported mode and unit from library_profile. Include only reviewed measures, version and optional exact hostedSource. A new key creates a reread. Use onlyIfNoHistory to refuse existing history.',
      t.Object(
        {
          ...confirmed,
          subjectId: id,
          versionSubjectId: t.Optional(id),
          mode,
          ...measure,
          additionalMeasures: t.Optional(
            t.Array(t.Object(measure, closed), { minItems: 1, maxItems: MAX_PROGRESS_MEASURES - 1 }),
          ),
          onlyIfNoHistory: t.Optional(t.Literal(true)),
          hostedSource: t.Optional(hostedSource),
        },
        closed,
      ),
      async ({ key, confirmed: _, ...body }) => {
        const { hostedSource, onlyIfNoHistory: _guard, ...input } = body;
        if (!parseSessionCreate(input, 'syntax').ok || (hostedSource && !checkSource(hostedSource)))
          invalid('Check mode, distinct scalar measures, total and exact hosted chapter.');
        const { progressSession: row } = result(await sessions().post(body, command(key)));
        if (row.mode !== body.mode || row.unit !== body.unit) uncertain();
        return {
          ...(await verify(row, row.id, 0, 'active')),
          identityChanged: row.subjectId !== body.subjectId || row.versionSubjectId !== (body.versionSubjectId ?? null),
        };
      },
      { access: 'draft', operations: ['progress_session.create', 'progress_session.read'] },
    ),
    tool(
      'library_progress_record',
      'Confirm one active session revision and one change. Use measureId and exact decimal amount, locator and decimal position, or add explicit manual unit IDs. Backward movement and zero are values. This never marks a finish.',
      t.Object({ ...reviewed, change }, closed),
      ({ change, ...target }) => {
        if ('locator' in change && progressLocatorIssue(change.locator)) invalid('Choose a valid locator.');
        return record(target, change);
      },
      { access: 'draft', operations: ['progress_session.record', 'progress_session.read'] },
      'replace',
    ),
    tool(
      'library_progress_remove_units',
      'Confirm removing only these manual unit IDs and optionally adding others in the same correction. Use at most 100 distinct IDs in total.',
      t.Object({ ...reviewed, remove: units, add: t.Optional(units) }, closed),
      ({ add, remove, ...target }) => {
        checkEdits(add, remove, 100);
        return record(target, { remove, ...(add && { add }) });
      },
      { access: 'discard', operations: ['progress_session.record', 'progress_session.read'] },
    ),
    tool(
      'library_progress_clear',
      'Explicitly confirm clearing one scalar measureId or all recorded values on this session. All includes sibling measures or manual units. This leaves the separate hosted checkpoint intact.',
      t.Object({ ...reviewed, clear }, closed),
      ({ clear, ...target }) =>
        record(target, { clear: true, ...('measureId' in clear && { measureId: clear.measureId }) }),
      { access: 'discard', operations: ['progress_session.record', 'progress_session.read'] },
    ),
    tool(
      'library_progress_mark_episodes',
      'Confirm the exact catalogue Episode Subject IDs to mark on this session. Check the same IDs with library_progress_episodes after receipt.',
      t.Object({ ...reviewed, add: episodes }, closed),
      ({ add, ...target }) => recordEpisodes(target, { add }),
      { access: 'draft', operations: ['progress_session.record_episodes'] },
    ),
    tool(
      'library_progress_correct_episodes',
      'Confirm removal of exact Episode marks or clear all catalogue Episode marks. A correction can add other marks in the same batch of 20. Check library_progress_episodes after receipt.',
      t.Object(
        {
          ...reviewed,
          change: t.Union([
            t.Object({ remove: episodes, add: t.Optional(episodes) }, closed),
            t.Object({ clear: t.Literal(true) }, closed),
          ]),
        },
        closed,
      ),
      ({ change, ...target }) => {
        if ('remove' in change) checkEdits(change.add, change.remove, 20);
        return recordEpisodes(target, change);
      },
      { access: 'discard', operations: ['progress_session.record_episodes'] },
    ),
    tool(
      'library_progress_transition',
      'Confirm completion or abandonment of one active reading, or reopen the exact completed or abandoned reading to correct it. Reopening removes the recorded completion. The journal and shelf remain independent.',
      t.Object({ ...reviewed, action: transition }, closed),
      async ({ sessionId, revision, action, key }) => {
        requireOperations(context, 'progress_session.' + action, 'progress_session.read');
        const endpoint = point(sessionId);
        const target = { complete: endpoint.$complete, abandon: endpoint.$abandon, reopen: endpoint.$reopen }[action];
        const { progressSession } = result(await target.post({ revision }, command(key)));
        return verify(
          progressSession,
          sessionId,
          revision,
          action === 'complete' ? 'completed' : action === 'abandon' ? 'abandoned' : 'active',
        );
      },
      { access: 'draft', operations: [...transitions, 'progress_session.read'], anyOf: transitions },
      'replace',
    ),
    tool(
      'library_progress_retire',
      'Only after explicit confirmation, retire this exact mistaken occurrence from private history and statistics. The receipt can be replayed. There is no ordinary restore for a retired session.',
      reviewedInput,
      async ({ sessionId, revision, key }) => {
        const { progressSession } = result(await point(sessionId).$retire.post({ revision }, command(key)));
        return verify(progressSession, sessionId, revision, 'retired');
      },
      { access: 'discard', operations: ['progress_session.retire'] },
    ),
  ];
}
