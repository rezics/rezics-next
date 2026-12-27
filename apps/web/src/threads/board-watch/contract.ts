import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { managedHref } from '../../community/realm-community/managed-address';
import { realmHomePath } from '../../community/realm-destination';

export type BoardWatchAdvice = 'available' | 'denied' | 'not-applicable';

export type BoardWatchTarget = Readonly<{ choiceId: string; policyRevision: number }>;
export type BoardWatchSelection = Readonly<{ choiceIds: readonly string[]; policyRevision: number }>;
export type BoardWatchScope = Readonly<{
  choices: readonly BoardWatchChoice[];
  policyRevision: number;
  incomplete: boolean;
}>;
export type BoardWatchChoice = Readonly<{ choiceId: string; fieldName: string; name: string }>;

function isWatchChoiceId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[47-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(value)
  );
}

function validPolicyRevision(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 2147483647;
}

export function isWatchTarget(value: unknown): value is BoardWatchTarget {
  return (
    record(value) &&
    exactKeys(value, ['choiceId', 'policyRevision']) &&
    isWatchChoiceId(value.choiceId) &&
    validPolicyRevision(value.policyRevision)
  );
}

export function isWatchSelection(value: unknown): value is BoardWatchSelection {
  return (
    record(value) &&
    exactKeys(value, ['choiceIds', 'policyRevision']) &&
    validPolicyRevision(value.policyRevision) &&
    Array.isArray(value.choiceIds) &&
    value.choiceIds.length > 0 &&
    value.choiceIds.length <= 32 &&
    value.choiceIds.every(isWatchChoiceId) &&
    new Set(value.choiceIds).size === value.choiceIds.length
  );
}

function isWatchChoice(value: unknown): value is BoardWatchChoice {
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

export function isWatchScope(value: unknown): value is BoardWatchScope {
  return (
    record(value) &&
    exactKeys(value, ['choices', 'policyRevision', 'incomplete']) &&
    validPolicyRevision(value.policyRevision) &&
    typeof value.incomplete === 'boolean' &&
    Array.isArray(value.choices) &&
    value.choices.length > 0 &&
    value.choices.length <= (value.incomplete ? 31 : 32) &&
    value.choices.every(isWatchChoice) &&
    new Set(value.choices.map((item) => item.choiceId)).size === value.choices.length
  );
}

export function watchOptionNames(scope: BoardWatchScope) {
  return scope.choices.map((item) => {
    const peers = scope.choices.filter((other) => item.fieldName === other.fieldName && item.name === other.name);
    const name =
      peers.length > 1
        ? item.name +
          ' · ' +
          shortenIdentifier(
            item.choiceId,
            peers.map((peer) => peer.choiceId),
          )
        : item.name;
    return { choiceId: item.choiceId, field: item.fieldName, name };
  });
}

export function watchScopeHref(realmId: string, scope: BoardWatchScope) {
  return managedHref(realmHomePath(realmId), {
    filters: scope.choices.map((item) => item.choiceId).join(','),
    ...(scope.choices.length > 1 ? { match: 'any' } : {}),
  });
}

export type BoardWatchPage = Readonly<{
  boardId: string;
  accountId: string;
  viewer: Readonly<{ state: 'current'; watching: boolean; revision: number; scope?: BoardWatchScope | null }>;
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
    selection?: BoardWatchSelection;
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

/** A null scope is unavailable. Only its absence can mean the whole place. */
export function decodeBoardWatchPage(value: unknown, boardId: string, accountId: string): BoardWatchPage | null {
  if (!record(value) || !exactKeys(value, ['boardId', 'accountId', 'viewer', 'actions', 'source'])) return null;
  if (value.boardId !== boardId || value.accountId !== accountId) return null;
  if (!record(value.viewer)) return null;
  const { scope } = value.viewer;
  if (!exactKeys(value.viewer, ['state', 'watching', 'revision', ...(scope === undefined ? [] : ['scope'])]))
    return null;
  if (scope !== undefined && (!value.viewer.watching || (scope !== null && !isWatchScope(scope)))) return null;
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
      ...(scope !== undefined
        ? {
            scope:
              scope &&
              Object.freeze({
                ...scope,
                choices: Object.freeze(scope.choices.map((choice) => Object.freeze({ ...choice }))),
              }),
          }
        : {}),
    }),
    actions: Object.freeze({
      watch: value.actions.watch,
      unwatch: value.actions.unwatch,
      replace: value.actions.replace,
    }),
    source: Object.freeze({ epoch: value.source.epoch as number, position: value.source.position }),
  });
}
