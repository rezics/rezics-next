import { isDeepStrictEqual } from 'node:util';
import { accessCheck, deadlineClient, within } from './access-port.ts';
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
import { readPublicationPolicy } from './publication-policy.ts';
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
type CurrentSubjectThreadEntry = Readonly<{
  state: 'current';
  actions: Readonly<{ createThread: BoardEntryAdvice }>;
  observations: Readonly<{
    subject: SubjectThreadContext['subject']['source'];
    place: SubjectThreadContext['place'];
    board: Readonly<{ initial: SourcePosition; final: SourcePosition }>;
    access: Readonly<{ initial: readonly SourcePosition[]; final: readonly SourcePosition[] }>;
  }>;
}> &
  (
    | Readonly<{ request: SelectedEntryRequest; board: BoardView }>
    | Readonly<{
        request: SubjectThreadEntryRequestBase & { selectedBoardId?: undefined };
        policy: { title: string | null; community: BoardView['community']; revision: string };
      }>
  );
export type SubjectThreadEntry =
  | Readonly<{
      state: 'not_selected';
      request: SubjectThreadEntryRequestBase & Readonly<{ selectedBoardId?: undefined }>;
    }>
  | Readonly<{ state: 'concealed' | 'unavailable'; request: SubjectThreadEntryRequest }>
  | CurrentSubjectThreadEntry;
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
  usePlacePolicy: boolean,
): boolean {
  return (
    board.id === selectedBoardId &&
    source.boardId === selectedBoardId &&
    source.subjectId === (usePlacePolicy ? null : context.subject.id) &&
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

function unavailableEntry(state: 'concealed' | 'unavailable', request: SubjectThreadEntryRequest): SubjectThreadEntry {
  return { state, request };
}

async function observe(
  dependencies: SubjectThreadEntryDependencies,
  boardId: string,
  subjectContext: SubjectThreadContext,
  usePlacePolicy: boolean,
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
      !exactSelection(selected.value, source, subjectContext, boardId, usePlacePolicy)
    )
      return { observation: null, state: 'concealed', anchors };
    const participation = await participationAdvice(dependencies, context.actor, selected.value, context.deadline);
    const action = usePlacePolicy
      ? await readPlaceCreationAdvice(dependencies, subjectContext.place.id, source.anchor, context)
      : await readBoardPageActionEvidence(dependencies, boardId, selected.value, [], context);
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

async function readPlaceCreationAdvice(
  dependencies: SubjectThreadEntryDependencies,
  placeId: string,
  anchor: AnchoredPosition,
  context: ReadContext,
): Promise<Awaited<ReturnType<typeof readBoardPageActionEvidence>>> {
  if (context.actor.kind === 'anonymous') return { createThread: false, threads: new Map(), anchors: [anchor] };
  const check = await accessCheck(
    dependencies.access,
    context.actor,
    'thread:create',
    { route: routeOf(placeId)!, id: placeId },
    {
      pool: dependencies.pool,
      deadline: context.deadline,
    },
  );
  const createThread = await withSubjectDiscussionReadSnapshot(dependencies.pool, context.deadline, (client) =>
    check(client),
  );
  return { createThread, threads: new Map(), anchors: [anchor] };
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

function publicEntry(
  target: SubjectThreadEntryRequest,
  context: SubjectThreadContext,
  initial: PreparedObservation,
  final: PreparedObservation,
): CurrentSubjectThreadEntry {
  const common = {
    state: 'current' as const,
    actions: { createThread: final.advice },
    observations: {
      subject: context.subject.source,
      place: context.place,
      board: { initial: sourcePosition(initial.source.anchor), final: sourcePosition(final.source.anchor) },
      access: {
        initial: initial.action.anchors.map(sourcePosition),
        final: final.action.anchors.map(sourcePosition),
      },
    },
  };
  const { title, community, securityRevision: revision } = final.board;
  return target.selectedBoardId === undefined
    ? { ...common, request: request(context, undefined), policy: { title, community, revision } }
    : { ...common, request: request(context, target.selectedBoardId), board: final.board };
}

/** Ordinary Subject visits use their place's publication policy and current place posting authority. */
export async function prepareSubjectThreadEntry(
  dependencies: SubjectThreadEntryDependencies,
  subjectContext: SubjectThreadContext,
  selectedBoardId: string | undefined,
  context: ReadContext,
): Promise<Readonly<{ initial: SubjectThreadEntry; finish(): Promise<EntryFinish> }>> {
  const usePlacePolicy = selectedBoardId === undefined;
  const destination = usePlacePolicy
    ? await readPublicationPolicy(
        dependencies.pool,
        { placeId: subjectContext.place.id, kind: subjectContext.kind },
        context.deadline,
      )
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

  const selectedRequest = usePlacePolicy ? request(subjectContext, undefined) : request(subjectContext, destination);
  const initialRead = await observe(dependencies, destination, subjectContext, usePlacePolicy, context);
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
  const initial = publicEntry(selectedRequest, subjectContext, initialObservation, initialObservation);
  return {
    initial,
    async finish() {
      const finalRead = await observe(dependencies, destination, subjectContext, usePlacePolicy, context);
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
        entry: publicEntry(selectedRequest, subjectContext, initialObservation, finalRead.observation),
        anchors,
      };
    },
  };
}
