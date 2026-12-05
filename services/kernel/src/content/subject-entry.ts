import { isDeepStrictEqual } from 'node:util';
import { deadlineClient, within } from './access-port.ts';
import type { RealmParticipationReadDecision } from '../community/participation.ts';
import { CommandUnavailableError } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { Actor } from '../request/access.ts';
import { readPartition } from '../partition/partition.ts';
import type { AnchoredPosition, BoardView, ReadContext } from './model.ts';
import type { ContentCommandDependencies } from './commands.ts';
import { ContentNotFoundError, readBoard, readBoardPageActionEvidence, type ContentReadDependencies } from './reads.ts';
import { withSubjectDiscussionReadSnapshot } from './subject-discussion-read-connection.ts';
import type { SubjectThreadContext } from './subject-threads-context.ts';
import readDefaultDiscussion from './read-realm-discussion-destination.sql';
import readSelectedBoard from './subject-entry-board.sql';

export type BoardEntryAdvice = 'allowed' | 'denied' | 'sign-in' | 'unavailable';
type SubjectThreadEntryRequestBase = Readonly<{
  subjectId: string;
  placeId: string;
  kind: SubjectThreadContext['kind'];
}>;
export type SubjectThreadEntryRequest =
  | (SubjectThreadEntryRequestBase & Readonly<{ selectedBoardId?: undefined }>)
  | (SubjectThreadEntryRequestBase & Readonly<{ selectedBoardId: string }>);
type SelectedEntryRequest = SubjectThreadEntryRequestBase & Readonly<{ selectedBoardId: string }>;
export type SubjectThreadEntry =
  | Readonly<{
      state: 'not_selected';
      request: SubjectThreadEntryRequestBase & Readonly<{ selectedBoardId?: undefined }>;
    }>
  | Readonly<{ state: 'concealed'; request: SelectedEntryRequest }>
  | Readonly<{ state: 'unavailable'; request: SelectedEntryRequest }>
  | Readonly<{
      state: 'current';
      request: SelectedEntryRequest;
      board: BoardView;
      actions: Readonly<{ createThread: BoardEntryAdvice }>;
      observations: Readonly<{
        subject: SubjectThreadContext['subject']['source'];
        place: SubjectThreadContext['place'];
        board: Readonly<{ initial: SourcePosition; final: SourcePosition }>;
        access: Readonly<{ initial: readonly SourcePosition[]; final: readonly SourcePosition[] }>;
      }>;
    }>;
export type SourcePosition = Readonly<{ partition: number; epoch: number; position: string }>;

export type SubjectThreadEntryDependencies = ContentReadDependencies &
  Pick<ContentCommandDependencies, 'realmParticipation'>;

type SelectedBoardSource = Readonly<{
  boardId: string;
  subjectId: string | null;
  realmId: string | null;
  purpose: 'discussion' | 'reviews';
  anchor: AnchoredPosition;
}>;
type Participation = Readonly<{ status: BoardEntryAdvice; allowed: boolean }>;
type PreparedObservation = Readonly<{
  board: BoardView;
  boardAnchor: AnchoredPosition;
  source: SelectedBoardSource;
  participation: Participation;
  action: Awaited<ReturnType<typeof readBoardPageActionEvidence>>;
  advice: BoardEntryAdvice;
}>;
type EntryFinish = Readonly<{ entry: SubjectThreadEntry; anchors: readonly AnchoredPosition[] }>;

function sourcePosition(anchor: AnchoredPosition): SourcePosition {
  return {
    partition: anchor.partition.partitionNo,
    epoch: anchor.epoch,
    position: anchor.position.toString(),
  };
}

function samePosition(left: AnchoredPosition, right: AnchoredPosition): boolean {
  return (
    left.partition.partitionNo === right.partition.partitionNo &&
    left.epoch === right.epoch &&
    left.position === right.position
  );
}

function boardPlaceMatches(board: BoardView, place: SubjectThreadContext['place']): boolean {
  return board.realmId === (place.kind === 'realm' ? place.id : null);
}

function boardPurposeMatches(board: BoardView, kind: SubjectThreadContext['kind']): boolean {
  return board.purpose === (kind === 'discussion' ? 'discussion' : 'reviews');
}

function exactSelection(
  board: BoardView,
  source: SelectedBoardSource,
  context: SubjectThreadContext,
  selectedBoardId: string,
  useRealmDefault: boolean,
): boolean {
  return (
    board.id === selectedBoardId &&
    source.boardId === selectedBoardId &&
    source.subjectId === (useRealmDefault ? null : context.subject.id) &&
    source.realmId === (context.place.kind === 'realm' ? context.place.id : null) &&
    boardPlaceMatches(board, context.place) &&
    boardPurposeMatches(board, context.kind)
  );
}

export function projectSubjectThreadCreateAdvice(
  actor: Actor,
  participation: BoardEntryAdvice,
  allowed: boolean,
): BoardEntryAdvice {
  if (actor.kind === 'anonymous') return 'sign-in';
  if (participation === 'unavailable') return 'unavailable';
  if (participation !== 'allowed') return 'denied';
  return allowed ? 'allowed' : 'denied';
}

function advice(actor: Actor, participation: Participation, allowed: boolean): BoardEntryAdvice {
  return projectSubjectThreadCreateAdvice(actor, participation.status, allowed);
}

async function participationAdvice(
  dependencies: SubjectThreadEntryDependencies,
  actor: Actor,
  board: BoardView,
  deadline: number,
): Promise<Participation> {
  if (actor.kind === 'anonymous') return { status: 'sign-in', allowed: false };
  if (board.realmId === null) return { status: 'allowed', allowed: true };
  if (!dependencies.realmParticipation) return { status: 'unavailable', allowed: false };
  const readDecision: RealmParticipationReadDecision = {};
  const allowed = await within(deadline, () =>
    dependencies.realmParticipation!(deadlineClient(dependencies.pool, deadline), {
      realmId: board.realmId!,
      actor,
      readDecision,
    }),
  );
  if (readDecision.readable === false) throw new ContentNotFoundError();
  return { status: allowed ? 'allowed' : 'denied', allowed };
}

function unavailable(error: unknown): boolean {
  return (
    error instanceof CommandUnavailableError ||
    (error instanceof ProblemError && error.code === 'dependency_unavailable') ||
    (error instanceof RangeError && error.message === 'Invalid read decision actions')
  );
}

async function readSelectedBoardSource(
  dependencies: SubjectThreadEntryDependencies,
  boardId: string,
  context: ReadContext,
): Promise<SelectedBoardSource | null> {
  const route = routeOf(boardId);
  if (route === null) return null;
  const partitionNo = partitionOf(route);
  const snapshot = await withSubjectDiscussionReadSnapshot(dependencies.pool, context.deadline, async (client) => {
    await client.query("SET LOCAL statement_timeout = '3000ms'");
    const partition = await readPartition(client, partitionNo);
    if (!partition) throw new CommandUnavailableError('deadline', partitionNo);
    if (partition.writeState === 'moved') throw new CommandUnavailableError('moved', partitionNo, partition.movedTo);
    const parameters = { route, board_id: boardId };
    const rows = await client.query<(typeof readSelectedBoard)['~reylo']['element']>(
      readSelectedBoard.sql,
      readSelectedBoard.params.map((name) => parameters[name as keyof typeof parameters]),
    );
    return { partition, row: rows.rows[0] };
  });
  const { partition, row } = snapshot;
  return row
    ? {
        boardId: row.board_id,
        subjectId: row.subject_id,
        realmId: row.realm_id,
        purpose: row.purpose,
        anchor: { partition, epoch: partition.epoch, position: partition.position },
      }
    : null;
}

async function realmDiscussionDestination(
  dependencies: SubjectThreadEntryDependencies,
  placeId: string,
  deadline: number,
): Promise<string | undefined> {
  const route = routeOf(placeId);
  if (route === null) return;
  return withSubjectDiscussionReadSnapshot(dependencies.pool, deadline, async (client) => {
    const partitionNo = partitionOf(route);
    const partition = await readPartition(client, partitionNo);
    if (!partition) throw new CommandUnavailableError('deadline', partitionNo);
    if (partition.writeState === 'moved') throw new CommandUnavailableError('moved', partitionNo);
    const row = await readDefaultDiscussion.run(client, { route, realm_id: placeId });
    return row?.board_id;
  });
}

function request(
  context: SubjectThreadContext,
  selectedBoardId: undefined,
): SubjectThreadEntryRequestBase & Readonly<{ selectedBoardId?: undefined }>;
function request(context: SubjectThreadContext, selectedBoardId: string): SelectedEntryRequest;
function request(context: SubjectThreadContext, selectedBoardId: string | undefined): SubjectThreadEntryRequest {
  return {
    subjectId: context.subject.id,
    placeId: context.place.id,
    kind: context.kind,
    ...(selectedBoardId === undefined ? {} : { selectedBoardId }),
  };
}

function unavailableEntry(state: 'concealed' | 'unavailable', request: SelectedEntryRequest): SubjectThreadEntry {
  return state === 'concealed' ? { state: 'concealed', request } : { state: 'unavailable', request };
}

async function observe(
  dependencies: SubjectThreadEntryDependencies,
  boardId: string,
  subjectContext: SubjectThreadContext,
  useRealmDefault: boolean,
  context: ReadContext,
): Promise<
  Readonly<{
    observation: PreparedObservation | null;
    state?: 'concealed' | 'unavailable';
    anchors: readonly AnchoredPosition[];
  }>
> {
  const anchors: AnchoredPosition[] = [];
  try {
    const selected = await readBoard(dependencies, boardId, context);
    anchors.push(selected.anchor);
    if (!selected.value) return { observation: null, state: 'concealed', anchors };
    const source = await readSelectedBoardSource(dependencies, boardId, context);
    if (!source) return { observation: null, state: 'concealed', anchors };
    anchors.push(source.anchor);
    if (
      !samePosition(selected.anchor, source.anchor) ||
      !exactSelection(selected.value, source, subjectContext, boardId, useRealmDefault)
    )
      return { observation: null, state: 'concealed', anchors };
    const participation = await participationAdvice(dependencies, context.actor, selected.value, context.deadline);
    const action = await readBoardPageActionEvidence(dependencies, boardId, selected.value, [], context);
    anchors.push(...action.anchors);
    return {
      observation: {
        board: selected.value,
        boardAnchor: selected.anchor,
        source,
        participation,
        action,
        advice: advice(context.actor, participation, action.createThread),
      },
      anchors,
    };
  } catch (error) {
    if (error instanceof ContentNotFoundError) return { observation: null, state: 'concealed', anchors };
    if (unavailable(error)) return { observation: null, state: 'unavailable', anchors };
    throw error;
  }
}

function matchesObservation(left: PreparedObservation, right: PreparedObservation): boolean {
  return (
    isDeepStrictEqual(left.board, right.board) &&
    samePosition(left.boardAnchor, right.boardAnchor) &&
    isDeepStrictEqual(left.source, right.source) &&
    isDeepStrictEqual(left.participation, right.participation) &&
    isDeepStrictEqual(left.action, right.action) &&
    left.advice === right.advice
  );
}

/** An ordinary Realm discussion visit uses its default destination. Explicit
 * selections keep their exact Subject association. Both renew posting evidence. */
export async function prepareSubjectThreadEntry(
  dependencies: SubjectThreadEntryDependencies,
  subjectContext: SubjectThreadContext,
  selectedBoardId: string | undefined,
  context: ReadContext,
): Promise<Readonly<{ initial: SubjectThreadEntry; finish(): Promise<EntryFinish> }>> {
  const useRealmDefault =
    selectedBoardId === undefined && subjectContext.place.kind === 'realm' && subjectContext.kind === 'discussion';
  const destination = useRealmDefault
    ? await realmDiscussionDestination(dependencies, subjectContext.place.id, context.deadline)
    : selectedBoardId;
  if (destination === undefined) {
    const selectedRequest = request(subjectContext, undefined);
    const initial: SubjectThreadEntry = { state: 'not_selected', request: selectedRequest };
    return {
      initial,
      async finish() {
        return { entry: initial, anchors: [] };
      },
    };
  }

  const selectedRequest = request(subjectContext, destination);
  const initialRead = await observe(dependencies, destination, subjectContext, useRealmDefault, context);
  if (!initialRead.observation) {
    const initial = unavailableEntry(initialRead.state ?? 'unavailable', selectedRequest);
    return {
      initial,
      async finish() {
        return { entry: initial, anchors: initialRead.anchors };
      },
    };
  }
  const initialObservation = initialRead.observation;
  const initial: SubjectThreadEntry = {
    state: 'current',
    request: selectedRequest,
    board: initialObservation.board,
    actions: { createThread: initialObservation.advice },
    observations: {
      subject: subjectContext.subject.source,
      place: subjectContext.place,
      board: {
        initial: sourcePosition(initialObservation.source.anchor),
        final: sourcePosition(initialObservation.source.anchor),
      },
      access: {
        initial: initialObservation.action.anchors.map(sourcePosition),
        final: initialObservation.action.anchors.map(sourcePosition),
      },
    },
  };
  return {
    initial,
    async finish() {
      const finalRead = await observe(dependencies, destination, subjectContext, useRealmDefault, context);
      const anchors = [...initialRead.anchors, ...finalRead.anchors];
      if (!finalRead.observation) {
        return {
          entry: unavailableEntry(finalRead.state ?? 'unavailable', selectedRequest),
          anchors,
        };
      }
      if (!matchesObservation(initialObservation, finalRead.observation))
        return { entry: unavailableEntry('unavailable', selectedRequest), anchors };
      return {
        entry: {
          state: 'current',
          request: selectedRequest,
          board: finalRead.observation.board,
          actions: { createThread: finalRead.observation.advice },
          observations: {
            subject: subjectContext.subject.source,
            place: subjectContext.place,
            board: {
              initial: sourcePosition(initialObservation.source.anchor),
              final: sourcePosition(finalRead.observation.source.anchor),
            },
            access: {
              initial: initialObservation.action.anchors.map(sourcePosition),
              final: finalRead.observation.action.anchors.map(sourcePosition),
            },
          },
        },
        anchors,
      };
    },
  };
}
