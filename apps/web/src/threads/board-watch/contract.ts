import { managedHref } from '../../community/realm-community/managed-address';
import { realmHomePath } from '../../community/realm-destination';

export type BoardWatchAdvice = 'available' | 'denied' | 'not-applicable';

export type BoardWatchSelection = Readonly<{ choiceId: string; policyRevision: number }>;
export type BoardWatchChoice = Readonly<{ choiceId: string; fieldName: string; name: string }>;

function isWatchChoiceId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[47-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(value)
  );
}

export function isWatchSelection(value: unknown): value is BoardWatchSelection {
  return (
    record(value) &&
    exactKeys(value, ['choiceId', 'policyRevision']) &&
    isWatchChoiceId(value.choiceId) &&
    typeof value.policyRevision === 'number' &&
    Number.isInteger(value.policyRevision) &&
    value.policyRevision >= 0 &&
    value.policyRevision <= 2147483647
  );
}

export function isWatchChoice(value: unknown): value is BoardWatchChoice {
  return (
    record(value) &&
    exactKeys(value, ['choiceId', 'fieldName', 'name']) &&
    isWatchChoiceId(value.choiceId) &&
    typeof value.fieldName === 'string' &&
    !!value.fieldName.trim() &&
    value.fieldName.length <= 80 &&
    typeof value.name === 'string' &&
    !!value.name.trim() &&
    value.name.length <= 512
  );
}

export function watchChoiceHref(realmId: string, choice: BoardWatchChoice) {
  return managedHref(realmHomePath(realmId), { filters: choice.choiceId });
}

export type BoardWatchPage = Readonly<{
  boardId: string;
  accountId: string;
  viewer: Readonly<{ state: 'current'; watching: boolean; revision: number; choice?: BoardWatchChoice | null }>;
  actions: Readonly<{ watch: BoardWatchAdvice; unwatch: BoardWatchAdvice; replace: BoardWatchAdvice }>;
  source: Readonly<{ epoch: number; position: string }>;
}>;

export type BoardWatchReadRequest = Readonly<{
  boardId: string;
  accountId: string;
  csrfToken: string;
  isCurrent?: () => boolean;
}>;

export type BoardWatchCommand = BoardWatchReadRequest &
  Readonly<{
    watching: boolean;
    expectedRevision: number;
    idempotencyKey: string;
    choice?: BoardWatchSelection;
    replace?: true;
  }>;

export type BoardWatchReadResult =
  | Readonly<{ kind: 'current'; page: BoardWatchPage }>
  | Readonly<{ kind: 'access-lost' | 'conflict' | 'unavailable' | 'unknown' }>;

export type BoardWatchCommandResult =
  | Readonly<{ kind: 'acknowledged'; watching: boolean; revision: number }>
  | Readonly<{ kind: 'conflict' | 'unknown' }>
  | Readonly<{ kind: 'refused'; reason: 'access-lost' | 'denied' | 'unavailable' }>;

export type BoardWatchNative = Readonly<{
  read(request: BoardWatchReadRequest): Promise<BoardWatchReadResult>;
  set(command: BoardWatchCommand): Promise<BoardWatchCommandResult>;
}>;

function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** A null choice marks an unavailable scope. Only an absent choice means the entire place. */
export function decodeBoardWatchPage(value: unknown, boardId: string, accountId: string): BoardWatchPage | null {
  if (!record(value) || !exactKeys(value, ['boardId', 'accountId', 'viewer', 'actions', 'source'])) return null;
  if (value.boardId !== boardId || value.accountId !== accountId) return null;
  if (!record(value.viewer)) return null;
  const { choice } = value.viewer;
  if (!exactKeys(value.viewer, ['state', 'watching', 'revision', ...(choice === undefined ? [] : ['choice'])]))
    return null;
  if (choice !== undefined && (!value.viewer.watching || (choice !== null && !isWatchChoice(choice)))) return null;
  if (
    value.viewer.state !== 'current' ||
    typeof value.viewer.watching !== 'boolean' ||
    !Number.isSafeInteger(value.viewer.revision) ||
    (value.viewer.revision as number) < 0
  )
    return null;
  if (!record(value.actions) || !exactKeys(value.actions, ['watch', 'unwatch', 'replace'])) return null;
  const allowed = (item: unknown): item is BoardWatchAdvice =>
    item === 'available' || item === 'denied' || item === 'not-applicable';
  if (!allowed(value.actions.watch) || !allowed(value.actions.unwatch) || !allowed(value.actions.replace)) return null;
  if (
    (value.viewer.watching && value.actions.watch !== 'not-applicable') ||
    (!value.viewer.watching &&
      (value.actions.unwatch !== 'not-applicable' || value.actions.replace !== 'not-applicable'))
  )
    return null;
  if (!record(value.source) || !exactKeys(value.source, ['epoch', 'position'])) return null;
  if (
    !Number.isSafeInteger(value.source.epoch) ||
    (value.source.epoch as number) < 0 ||
    typeof value.source.position !== 'string' ||
    !/^(0|[1-9]\d*)$/u.test(value.source.position)
  )
    return null;

  return Object.freeze({
    boardId,
    accountId,
    viewer: Object.freeze({
      state: 'current' as const,
      watching: value.viewer.watching,
      revision: value.viewer.revision as number,
      ...(choice !== undefined ? { choice: choice && Object.freeze({ ...choice }) } : {}),
    }),
    actions: Object.freeze({
      watch: value.actions.watch,
      unwatch: value.actions.unwatch,
      replace: value.actions.replace,
    }),
    source: Object.freeze({ epoch: value.source.epoch as number, position: value.source.position }),
  });
}
