import type { Database } from 'bun:sqlite';
import type { CodexPool } from './app-server.ts';
import { migrate } from './db.ts';
import { managerOwnership, ownedGoals } from './manager-ownership.ts';
export { managerOwnership, ownedGoals, readManagerOwnership, resolveGoalManager } from './manager-ownership.ts';

export type ManagerLimits = { turns: number; turnsWithoutDecision: number; wallMs: number };
export type ManagerSpec = {
  id: string;
  goal: string;
  /** Goals this session owns. A session without the field owns only `goal`. */
  goals?: string[];
  objective: string;
  brief: string;
  cwd: string;
  engine: 'codex' | 'claude';
  pool: CodexPool;
  budget: number;
  model?: string;
  effort: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
  supermanager: string;
  compactTokens?: number;
  limits: ManagerLimits;
};
export type GoalState = {
  status: 'active' | 'paused' | 'complete' | 'blocked' | 'usageLimited' | 'budgetLimited';
  tokensUsed: number;
  timeUsedSeconds: number;
  tokenBudget: number | null;
};
export type ManagerTurnDisposition = {
  threadId: string;
  turnId: string;
  status: 'inProgress' | 'completed' | 'interrupted' | 'failed';
  intent: 'work' | 'controller-park' | 'controller-stop';
  at: number;
  strandedReported?: boolean;
};

export type ManagerSessionSnapshot = ManagerSpec & {
  /** Existing persisted sessions without a kind remain managed sessions. */
  kind?: 'managed';
  threadId: string | null;
  activeTurnId: string | null;
  /** This controller parked native Goal autonomy after a completed turn; only an admitted inbox wake resumes it. */
  waitingForInbox?: boolean;
  /** One current-session turn only; interrupt intent is persisted before signaling this exact identity. */
  turnDisposition?: ManagerTurnDisposition;
  status: 'starting' | 'running' | 'paused' | 'complete' | 'renewal-failed';
  startedAt: number;
  turns: number;
  turnsWithoutDecision: number;
  decision: boolean;
  countedTurn: string | null;
  /** Host clock when the counted turn started; a backlog brief written since then is the turn's decision. */
  turnStartedAt?: number;
  goalState: GoalState | null;
  usage: unknown;
};
export type ManagedManagerState = ManagerSessionSnapshot & { history?: ManagerSessionSnapshot[] };
/** An existing provider session registered for authority only; it is not a managed model session. */
type ResidentManagedFields = Exclude<keyof ManagerSessionSnapshot, 'kind' | 'id' | 'status' | 'threadId'>;
export type ResidentSupermanagerState = Pick<ManagerSessionSnapshot, 'id' | 'status' | 'threadId'> & {
  kind: 'resident-supermanager';
  provider: 'codex' | 'claude';
  status: 'running';
  threadId: string;
  registeredAt: string;
} & { [Key in ResidentManagedFields]?: never } & { history?: never };
export type ManagerState = ManagedManagerState | ResidentSupermanagerState;

/** Observational projection shared by public status; native Goal state remains independent of lifecycle status. */
export function readManagerOperationalStatus(db: Database) {
  if (!db.query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'manager_sessions'").get()) return [];
  const states = (db.query('SELECT id, state FROM manager_sessions').all() as { id: string; state: string }[]).flatMap(
    (row) => {
      try {
        const state = JSON.parse(row.state) as ManagerState;
        return state && typeof state.status === 'string' ? [{ ...state, id: row.id }] : [];
      } catch {
        return [];
      }
    },
  );
  const byId = new Map(states.map((state) => [state.id, state]));
  return managerOwnership(states).map((owner) => {
    const state = byId.get(owner.id)!;
    if (state.kind === 'resident-supermanager') return owner;
    const turn = state.turnDisposition?.threadId === state.threadId ? state.turnDisposition : undefined;
    const unexpected = unexpectedManagerTurn(state);
    return {
      ...owner,
      operation:
        state.status !== 'running'
          ? state.status
          : state.waitingForInbox
            ? 'waiting-for-inbox'
            : unexpected
              ? `turn-${turn?.status}`
              : state.activeTurnId
                ? 'active-turn'
                : 'idle',
      threadId: state.threadId,
      activeTurnId: state.activeTurnId,
      waitingForInbox: state.waitingForInbox === true,
      nativeGoalStatus: state.goalState?.status ?? null,
      turnDisposition: turn ?? null,
    };
  });
}

export type GoalManagerAuthority = {
  id: string;
  sessionId: string;
  kind: string;
  engine: string | null;
  goals: string[];
  supermanager: string | null;
  goalStatus: string | null;
};

/** The sole running managed owner of a Goal, including the persisted provider session that authenticates it. */
export function currentGoalManagerAuthority(db: Database, goal: string): GoalManagerAuthority | undefined {
  if (!db.query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'manager_sessions'").get())
    return undefined;
  const owners = (db.query('SELECT id, state FROM manager_sessions').all() as { id: string; state: string }[]).flatMap(
    (row) => {
      let state: ManagerState;
      try {
        state = JSON.parse(row.state) as ManagerState;
      } catch {
        return [];
      }
      if (
        !state ||
        typeof state !== 'object' ||
        Array.isArray(state) ||
        state.status !== 'running' ||
        state.kind === 'resident-supermanager' ||
        (state.kind !== undefined && state.kind !== 'managed')
      )
        return [];
      const goals = ownedGoals(state);
      if (!(goals.includes(goal) || (goals.length === 0 && row.id === goal))) return [];
      return [{ id: row.id, state, goals }];
    },
  );
  if (owners.length !== 1) return undefined;
  const owner = owners[0]!;
  const state = owner.state;
  if (typeof state.threadId !== 'string' || !state.threadId) return undefined;
  return {
    id: owner.id,
    sessionId: state.threadId,
    kind: state.kind ?? 'managed',
    engine: typeof state.engine === 'string' ? state.engine : null,
    goals: [...owner.goals],
    supermanager: typeof state.supermanager === 'string' ? state.supermanager : null,
    goalStatus: state.goalState?.status ?? null,
  };
}

export type CompletionEvidence = { passed: boolean; evidencePath: string; summary: string };

function isResidentSupermanager(state: ManagerState): state is ResidentSupermanagerState {
  return state.kind === 'resident-supermanager';
}

function unexpectedManagerTurn(state: ManagedManagerState): boolean {
  const turn = state.turnDisposition;
  return (
    turn?.threadId === state.threadId &&
    turn?.intent === 'work' &&
    (turn.status === 'interrupted' || turn.status === 'failed')
  );
}

const managerDecisionMigration = {
  module: 'manager-decisions',
  version: 1,
  sql: `CREATE TABLE manager_turn_decisions (
    manager TEXT NOT NULL,
    thread_id TEXT,
    turn_id TEXT,
    decided_at INTEGER NOT NULL,
    CHECK(thread_id IS NULL OR length(thread_id) > 0),
    CHECK(turn_id IS NULL OR length(turn_id) > 0)
  );
  CREATE UNIQUE INDEX manager_turn_decision_once
    ON manager_turn_decisions(manager, thread_id, turn_id) WHERE turn_id IS NOT NULL;
  CREATE UNIQUE INDEX manager_pending_decision_once
    ON manager_turn_decisions(manager, thread_id) WHERE turn_id IS NULL AND thread_id IS NOT NULL;
  CREATE UNIQUE INDEX manager_unassigned_decision_once
    ON manager_turn_decisions(manager) WHERE turn_id IS NULL AND thread_id IS NULL;`,
} as const;

/** Persist a manager decision locally so a public CLI command never waits on the manager host. */
export function recordManagerDecision(db: Database, id: string, at = Date.now()): void {
  if (!db.query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'manager_sessions'").get())
    throw new Error(`Unknown manager: ${id}`);
  const session = db.query('SELECT state FROM manager_sessions WHERE id = ?');
  const read = () => {
    const row = session.get(id) as { state: string } | null;
    if (!row) throw new Error(`Unknown manager: ${id}`);
    return JSON.parse(row.state) as ManagerState;
  };
  // An external resident has no managed turn. Keep that path free of writes.
  if (isResidentSupermanager(read())) return;
  migrate(db, [managerDecisionMigration]);
  db.transaction(() => {
    const state = read();
    if (isResidentSupermanager(state)) return;
    const { threadId, activeTurnId } = state;
    db.query(
      'INSERT OR IGNORE INTO manager_turn_decisions(manager, thread_id, turn_id, decided_at) VALUES (?, ?, ?, ?)',
    ).run(id, threadId, threadId ? (activeTurnId ?? null) : null, at);
  }).immediate();
}
const managerSessionMigration = {
  module: 'managers',
  version: 1,
  sql: 'CREATE TABLE manager_sessions (id TEXT PRIMARY KEY, state TEXT NOT NULL);',
} as const;

/** Persist an external resident without constructing the managed session host. */
export function registerResidentSupermanager(
  db: Database,
  id: string,
  sessionId: string,
  options: { provider?: ResidentSupermanagerState['provider']; replaceSession?: string } = {},
  now = Date.now(),
): ResidentSupermanagerState {
  if (!id || id.trim() !== id) throw new Error('Configured supermanager identity is missing or malformed');
  const provider = options.provider ?? 'claude';
  if (provider !== 'claude' && provider !== 'codex') throw new Error('Resident provider is unsupported');
  const validSession = (value: unknown) =>
    typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
  if (!validSession(sessionId)) throw new Error('Resident provider session ID is malformed');
  if (options.replaceSession !== undefined && !validSession(options.replaceSession))
    throw new Error('Previous resident session ID is malformed');
  migrate(db, [managerSessionMigration]);
  let registered!: ResidentSupermanagerState;
  db.transaction(() => {
    const rows = db.query('SELECT id, state FROM manager_sessions').all() as {
      id: string;
      state: string;
    }[];
    const parsed = rows.map((row) => {
      try {
        return {
          row,
          state: JSON.parse(row.state) as {
            id?: unknown;
            kind?: unknown;
            provider?: unknown;
            status?: unknown;
            threadId?: unknown;
            sessionId?: unknown;
          },
        };
      } catch {
        return { row, state: undefined };
      }
    });
    const assignedElsewhere = parsed.find(
      ({ row, state }) => row.id !== id && (state?.threadId === sessionId || state?.sessionId === sessionId),
    );
    if (assignedElsewhere)
      throw new Error(`Provider session is already assigned to manager ${assignedElsewhere.row.id}`);

    const current = parsed.find(({ row }) => row.id === id);
    const state = current?.state as Partial<ResidentSupermanagerState> | undefined;
    const resident =
      state?.kind === 'resident-supermanager' &&
      state.id === id &&
      (state.provider === 'claude' || state.provider === 'codex') &&
      state.status === 'running';
    if (options.replaceSession !== undefined && (!resident || state?.threadId !== options.replaceSession))
      throw new Error('Resident session replacement mismatch; the registered session has changed or is missing');
    if (current) {
      if (!resident)
        throw new Error(
          `Manager ${id} already has a persisted session; refusing to replace it with a resident session`,
        );
      if (state?.threadId === sessionId && state.provider === provider) {
        registered = state as ResidentSupermanagerState;
        return;
      }
      if (options.replaceSession === undefined)
        throw new Error(
          `Resident supermanager ${id} is already registered to another session; use --replace-session <previous-thread-id>`,
        );
    }

    registered = {
      kind: 'resident-supermanager',
      id,
      provider,
      threadId: sessionId,
      status: 'running',
      registeredAt: new Date(now).toISOString(),
    };
    db.query(
      'INSERT INTO manager_sessions(id, state) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET state = excluded.state',
    ).run(id, JSON.stringify(registered));
  }).immediate();
  return registered;
}
